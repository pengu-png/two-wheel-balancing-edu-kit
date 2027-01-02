#pragma once
#include <cmath>
#include <algorithm>

inline bool validObservation(float angle,float rate,float norm) {
  return std::isfinite(angle) && std::isfinite(rate) && norm>0.2f && norm<2.0f;
}

struct Balance {
  // Percent per degree, percent per degree-second, percent per degree/s.
  float kp=1.5f, ki=0, kd=.08f;
  float integral=0, gyro=0;
  void compute(float dt, bool active, float requestLimit=15.f) {
    request=0;
    if (!active || fault) { integral=0; return; }
    float next=std::clamp(integral+pitch*dt,-2.f,2.f);
    float pd=kp*pitch+kd*gyro;
    float candidate=pd+ki*next;
    if (ki>0 && (std::abs(candidate)<=requestLimit || candidate*pitch<0)) integral=next;
    request=std::clamp(pd+ki*integral,-requestLimit,requestLimit);
  }

  float pitch = 0, request = 0;
  bool initialized = false;
  const char *fault = nullptr;

  void stop(const char *reason) {
    if (!fault) fault = reason;
    request = 0;
  }

  // Start a fresh trial from the next valid sample; PID gains are preserved.
  void restart() {
    integral = gyro = request = pitch = 0;
    initialized = false;
    fault = nullptr;
  }

  void update(float angle, float rate, float norm, float dt) {
    if (fault) return;
    if (!(dt > 0 && dt < 0.02f)) return stop("timing");
    if (!std::isfinite(angle) || !std::isfinite(rate) ||
        !(norm > 0.2f && norm < 2.0f)) return stop("sample");
    // Gate accelerometer corrections around the measured upright norm.
    bool gravity = std::abs(norm - 1.11f) <= 0.18f;
    if (!initialized) {
      if (!gravity) return;
      pitch = angle;
      initialized = true;
    } else {
      pitch += rate * dt;
      if (gravity) pitch += (angle - pitch) * dt / (0.25f + dt);
    }
    if (std::abs(pitch) >= 35) return stop("tilt");
    gyro=rate;
  }
};

inline bool selfTest() {
  Balance c;
  c.update(0,0,1.11f,.005f);
  c.update(-20,100,1.6f,.005f);
  c.compute(.005f,true);
  if (c.pitch!=.5f || c.request<=0) return false;
  c.update(0,0,1.11f,.005f);
  if (!(c.pitch>0 && c.pitch<.5f)) return false;
  c.ki=.5f;
  c.pitch=1;
  c.compute(.005f,true);
  if (c.integral<=0) return false;
  float i=c.integral;
  c.gyro=200;
  c.compute(.005f,true);
  if (c.integral!=i || c.request!=15) return false;
  c.compute(.005f,false);
  if (c.integral!=0 || c.request!=0) return false;
  c.update(NAN,0,1,.005f);
  c.compute(.005f,true);
  return c.fault && c.request==0;
}
