// DRIVE: motor outputs enabled for supported trials. Comment out the next line for DRY.
#define SUPPORTED_FIXTURE_TRIAL
// Comment out to restore encoder fault/travel enforcement and continuous wireless DRIVE.
#define SUPPORTED_IMU_ONLY_TRIAL

#include <Arduino.h>
#include <Wire.h>
#include "balance.h"
#include "interlock.h"
#include "hotspot.h"
bool wireless=false;
#include "esp32-hal-rmt.h"
struct Encoder;

#ifndef CONFIG_IDF_TARGET_ESP32
#error Select ESP32 Dev Module
#endif

bool readBytes(uint8_t addr, uint8_t reg, uint8_t *data, size_t count) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) || Wire.requestFrom(addr, count) != count) return false;
  return Wire.readBytes(data, count) == count;
}

bool configure(uint8_t addr, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}
constexpr uint8_t imu = 0x68;
struct Encoder {
  uint8_t a, b;
  volatile uint8_t state;
  volatile int32_t ticks;
  volatile uint32_t errors;
};
Encoder left{32,33,0,0,0}, right{19,18,0,0,0};
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
DRAM_ATTR const int8_t delta[16] = {0,1,-1,0,-1,0,0,1,1,0,0,-1,0,-1,1,0};

uint8_t ARDUINO_ISR_ATTR channels(Encoder &e) {
  return (digitalRead(e.a)<<1) | digitalRead(e.b);
}

void ARDUINO_ISR_ATTR countEdge(void *arg) {
  Encoder &e = *static_cast<Encoder*>(arg);
  portENTER_CRITICAL_ISR(&mux);
  uint8_t next = channels(e);
  if ((e.state ^ next) == 3) e.errors = e.errors + 1;
  e.ticks = e.ticks + delta[4*e.state + next];
  e.state = next;
  portEXIT_CRITICAL_ISR(&mux);
}


// Only the DRIVE build attaches motor peripherals. Boot remains disarmed.
#ifdef SUPPORTED_FIXTURE_TRIAL
constexpr bool driveEnabled = true;
#else
constexpr bool driveEnabled = false;
#endif
#ifdef SUPPORTED_IMU_ONLY_TRIAL
constexpr bool imuOnlyTrial = driveEnabled;
#else
constexpr bool imuOnlyTrial = false;
#endif
Balance controller;
Interlock gate;
constexpr int pins[] = {14,27,26,25};
rmt_data_t packet[4];
int pending = -1;
const char *states[] = {"WAIT","READY","SETTLING","VERIFY","ACTIVE","STOPPED"};

bool transmit(int highUs) {
  if (pending>=0) {
    if (!rmtTransmitCompleted(pins[pending]) ||
        !rmtTransmitCompleted(pins[pending+2])) return false;
    pending = -1;
  }
  if (!highUs) return true;
  for (auto &cycle : packet) {
    cycle.level0=1; cycle.duration0=abs(highUs);
    cycle.level1=0; cycle.duration1=1000-abs(highUs);
  }
  pending = highUs>0 ? 0 : 1;
  return rmtWriteAsync(pins[pending],packet,4) &&
         rmtWriteAsync(pins[pending+2],packet,4);
}

void setup() {
  for (int pin : pins) {
    pinMode(pin,OUTPUT);
    digitalWrite(pin,LOW);
  }
  pinMode(0,INPUT_PULLUP);
  Serial.begin(115200);
  Wire.setTimeOut(5);
  uint8_t id;
  if (!selfTest() || !gateTest()) gate.stop("selftest");
  else if (!Wire.begin(21,22,400000) || !readBytes(imu,0x75,&id,1) || id!=0x68 ||
           !configure(imu,0x6B,1) || !configure(imu,0x1A,4) ||
           !configure(imu,0x1B,0) || !configure(imu,0x1C,0)) gate.stop("init");
  if (driveEnabled && gate.state!=Interlock::STOPPED) {
    for (int pin : pins) {
      if (!rmtInit(pin,RMT_TX_MODE,RMT_MEM_NUM_BLOCKS_1,1000000) ||
          !rmtSetEOT(pin,0)) { gate.stop("rmt"); break; }
    }
  }
  for (Encoder *e : {&left, &right}) {
    pinMode(e->a, INPUT_PULLUP);
    pinMode(e->b, INPUT_PULLUP);
    e->state = channels(*e);
    attachInterruptArg(e->a, countEdge, e, CHANGE);
    attachInterruptArg(e->b, countEdge, e, CHANGE);
  }

  wireless=tuning::begin();
  if (!wireless && !tuning::usbOnly) gate.stop("wifi_init");
  delay(500);
  // Consume only the optional trailing LF of the USB setup line.
  if (Serial.peek()=='\n') Serial.read();
  gate.since=millis();
  // Wireless DRIVE runs until Stop, E-stop or a safety trip. Serial keeps its 1.2 s limit.
  if (!driveEnabled) gate.activeMs=6000;
  else if (wireless) gate.activeMs=0;
  gate.imuOnly=imuOnlyTrial;
  if (gate.state!=Interlock::STOPPED) Serial.println(driveEnabled ? "Supported DRIVE self-tests PASS" : "Supported DRY self-tests PASS");
  Serial.println("ms,state,reason,pitch,high_us,left,right,errL,errR,phase_ms,hb_age_ms,rate,request,applied_us");
}

Link host;

void serviceLink() {
  if (wireless) tuning::service(controller,gate,host.seen || host.n);
  host.check(gate,millis());
  if (!digitalRead(0)) gate.stop("button");
  for (int i=0;i<32 && Serial.available();++i) {
    char c=Serial.read();
    if (tuning::owner) { gate.stop("serial_conflict"); continue; }
    host.input(controller,gate,millis(),c);
    if (host.reply) {
      Serial.printf("%s %.3f %.3f %.3f\n",host.reply,controller.kp,controller.ki,controller.kd);
      host.reply=nullptr;
    }
  }
  if (Serial.available()>32) gate.stop("overflow");
}

void loop() {
  static uint32_t last,report;
  static int prior=-1;
  serviceLink();
  uint32_t now=micros();
  if (now-last<5000) { delayMicroseconds(40); return; }
  float dt=last ? (now-last)*1e-6f : .005f;
  last=now;
  int pulse=0;
  uint8_t b[14];
  // A latched stop permits fresh IMU observations only. Never update PID or drive here.
  const bool monitorOnly=gate.state==Interlock::STOPPED && !gate.resettable;
  bool measured=false;
  float accelPitch=0, measuredRate=0;
  if (!monitorOnly || (wireless && controller.initialized)) {
    if (!readBytes(imu,0x3B,b,sizeof b)) gate.stop("I2C");
    else {
      auto raw = [&](int n) { return int16_t((b[n]<<8)|b[n+1]); };
      float x=raw(0)/16384.f,y=raw(2)/16384.f,z=raw(4)/16384.f;
      float angle=atan2f(-x,z)*RAD_TO_DEG-4.810f;
      float rate=raw(10)/131.f+4.3621f;
      float norm=sqrtf(x*x+y*y+z*z);
      accelPitch=angle-tuning::trial.offset;
      measuredRate=rate;
      measured=validObservation(accelPitch,rate,norm);
      if (!monitorOnly) {
        const auto before=gate.state;
        const char *pose=poseFault(norm,angle,y,gate.wideLimits());
        const bool preparing=before==Interlock::SETTLING || before==Interlock::VERIFY;
        // Temporary acceleration or sideways jolts invalidate the quiet window.
        // Controller/sensor faults stay hard; continuous pose limits are recoverable.
        const bool transient=preparing && pose && fabsf(angle)<=(gate.wideLimits() ? 30 : 26);
        const bool quietSensors=!pose && fabsf(norm-1.11f)<.10f &&
                         fabsf(y)<.25f && fabsf(raw(8)/131.f+7.5676f)<10 &&
                         fabsf(raw(12)/131.f-3.29056f)<10;
        const bool quiet=quietSensors && fabsf(accelPitch)<4;
        controller.update(accelPitch,rate,norm,dt);
        const bool pressed=digitalRead(0)==LOW;
        if (gate.state==Interlock::STOPPED)
          tuning::trial.observeRaw(millis(),accelPitch,rate,measured && quiet);
        else
          tuning::trial.observe(millis(),controller,quietSensors && (!gate.resettable || fabsf(controller.pitch)<1));
        const float maxTilt=gate.tiltLimit(tuning::owner!=0);
        if (fabsf(controller.pitch+tuning::trial.offset)>=maxTilt)
          gate.motionStop(maxTilt==22.f ? "tilt_limit" : "absolute_tilt", millis());
        bool blocked=false;
        if (controller.fault) {
          if (gate.wideLimits() && !strcmp(controller.fault,"tilt"))
            gate.motionStop("tilt_limit",millis());
          else { gate.stop(controller.fault); blocked=true; }
        }
        else if (!controller.initialized) { gate.stop("uninitialized"); blocked=true; }
        else if (pose && !transient) { gate.motionStop(pose,millis()); blocked=true; }
        else if (micros()-now>3000) { gate.stop("stale"); blocked=true; }
        if (!blocked) serviceLink();
        static long baseL,baseR;
        portENTER_CRITICAL(&mux);
        long ticksL=left.ticks,ticksR=right.ticks;
        bool badEncoder=left.errors || right.errors;
        portEXIT_CRITICAL(&mux);
        if (gate.resettable && (ticksL!=baseL || ticksR!=baseR)) tuning::trial.still=false;
        if (gate.state!=Interlock::ACTIVE) { baseL=ticksL; baseR=ticksR; }
        if (!imuOnlyTrial && badEncoder) gate.stop("encoder");
        if (!imuOnlyTrial && (abs(ticksL-baseL)>=gate.travelLimit() || abs(ticksR-baseR)>=gate.travelLimit()))
          gate.motionStop(gate.wideLimits() ? "travel_limit" : "travel", millis());
        if (tuning::owner && gate.state==Interlock::ACTIVE && maxTilt==8.f) {
          if (fabsf(controller.pitch)>6 || fabsf(controller.pitch+tuning::trial.offset)>6) gate.stop("tilt_6deg");
          else if (!imuOnlyTrial && (abs(ticksL-baseL)>=100 || abs(ticksR-baseR)>=100)) gate.stop("travel_100");
        }
        controller.compute(dt,gate.state==Interlock::ACTIVE,gate.requestLimit(tuning::owner!=0));
        if (gate.resettable && (pressed || (!gate.wideLimits() && fabsf(rate)>=gate.rateLimit())))
          gate.stop("stopped_fault");
        if (gate.state!=Interlock::STOPPED) pulse=gate.tick(millis(),pressed,controller.pitch,rate,controller.request,quiet,tuning::owner!=0);
        static bool previousTransient=false;
        if ((gate.state==Interlock::STOPPED && before!=Interlock::STOPPED) || (transient && !previousTransient)) {
          Serial.printf("EVENT ms=%lu from=%s reason=%s xyz_g=%.4f/%.4f/%.4f norm_g=%.4f accel_deg=%.3f pitch_deg=%.3f gy_dps=%.3f dt_ms=%.3f\n",
            (unsigned long)millis(),states[before],gate.state==Interlock::STOPPED ? gate.reason : pose,x,y,z,norm,angle,controller.pitch,rate,dt*1000);
        }
        previousTransient=transient;
      }
    }
    if (!monitorOnly && driveEnabled && !transmit(pulse)) pulse=gate.stop("TX");
  }
  if (prior!=gate.state || millis()-report>=20 || (host.status && millis()-report>=20)) {
    host.status=false;

    prior=gate.state;
    report=millis();
    portENTER_CRITICAL(&mux);
    long l=left.ticks,r=right.ticks;
    unsigned long le=left.errors,re=right.errors;
    portEXIT_CRITICAL(&mux);
    if (wireless && controller.initialized && measured) {
      const bool raw=gate.state==Interlock::STOPPED;
      tuning::Sample sample{report,raw?accelPitch:controller.pitch,raw?measuredRate:controller.gyro,gate.state,
        tuning::trial.armed && gate.state==Interlock::READY,driveEnabled,tuning::trial.offset,
        gate.resettable,tuning::trial.resetReady(gate,report),gate.reason,raw,
        gate.state==Interlock::ACTIVE ? controller.request : 0.f,driveEnabled ? pulse : 0,l,r,le,re,imuOnlyTrial};
      xQueueOverwrite(tuning::samples,&sample);
    }
    Serial.printf("%lu,%s,%s,%.2f,%d,%ld,%ld,%lu,%lu,%lu,%lu,%.3f,%.3f,%d\n",(unsigned long)report,
      states[prior],gate.reason,controller.pitch,pulse,l,r,le,re,(unsigned long)(report-gate.since),(unsigned long)(report-host.beat),
      controller.gyro,gate.state==Interlock::ACTIVE ? controller.request : 0.f,driveEnabled ? pulse : 0);
  }
}
