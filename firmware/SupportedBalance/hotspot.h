#pragma once
#include <WiFi.h>
#include <ESPmDNS.h>
#include "station.h"
#include <WebSocketsServer.h>
#include <Preferences.h>
#include <esp_random.h>
#include <atomic>
#include "tuning.h"

namespace tuning {
struct Sample { uint32_t at; float pitch, rate; Interlock::State state; bool armed, drive; float offset; bool resettable, ready; const char *reason; bool rawPitch;
  float request; int appliedUs; long leftTicks, rightTicks; unsigned long leftErrors, rightErrors; bool imuOnly;
};
struct Reply { uint32_t session, id; const char *error; };
static QueueHandle_t requests, stops, replies, samples;
static std::atomic<uint32_t> live{0}, pong{0};
static uint32_t owner=0;
static Trial trial;
static std::atomic<uint32_t> echo{0};
static std::atomic<bool> seenEcho{false}, emergency{false};
static WebSocketsServer server(81);
static String privatePath;
static bool usbOnly=false;
static uint8_t peer=255;
static uint32_t generation=0;
static bool pending=false;

inline void ack(uint8_t client, uint32_t id, const char *error) {
  JsonDocument doc;
  doc["type"]="ack";
  doc["id"]=id;
  doc["ok"]=!error;
  if (error) doc["error"]=error;
  String text;
  serializeJson(doc,text);
  server.sendTXT(client,text);
}

inline void event(uint8_t client, WStype_t type, uint8_t *payload, size_t len) {
  if (type==WStype_CONNECTED) {
    if (peer!=255 || !matchesPath(privatePath.c_str(),payload,len)) {
      server.disconnect(client);
      return;
    }
    peer=client;
    pending=false;
    pong=millis();
    seenEcho=false;
    live=++generation;
    return;
  }
  if (peer!=client) return;
  if (type==WStype_DISCONNECTED) { live=0; peer=255; return; }
  if (type==WStype_PONG) { pong=millis(); return; }
  if (type!=WStype_TEXT || len>512) return;
  JsonDocument doc;
  if (deserializeJson(doc,payload,len)) return;
  if (doc["type"]=="fixture_heartbeat" && doc["timestamp_ms"].is<uint32_t>()) {
    uint32_t at=doc["timestamp_ms"].as<uint32_t>();
    if (dashboardEchoFresh(true,at,millis())) { echo=at; seenEcho=true; }
    return;
  }
  if (!doc["id"].is<uint32_t>()) return;
  Request req{generation,doc["id"].as<uint32_t>(),millis(),false,{}};
  if (auto error=decode(doc,req)) return ack(client,req.id,error);
  if (req.action==Request::ESTOP) emergency=true;
  if (req.stop) { xQueueOverwrite(stops,&req); return; }
  Sample recent;
  const uint32_t lastPong=pong.load();
  if (pending || !xQueuePeek(samples,&recent,0) || millis()-recent.at>=250 ||
      millis()-lastPong>=400 || !xQueueSend(requests,&req,0))
    return ack(client,req.id,"Busy or stale fixture");
  pending=true;
}

inline void network(void *) {
  Sample sample{};
  uint32_t last=0, ping=0;
  for (;;) {
    if (!WiFi.isConnected()) {
      live=0;
      if (peer!=255) server.disconnect(peer);
      peer=255;
      vTaskDelay(pdMS_TO_TICKS(50));
      continue;
    }
    server.loop();
    Reply reply;
    while (xQueueReceive(replies,&reply,0)) {
      if (peer!=255 && reply.session==generation) {
        pending=false;
        ack(peer,reply.id,reply.error);
      }
    }
    if (peer!=255 && millis()-ping>=100) {
      ping=millis();
      server.sendPing(peer);
    }
    if (peer!=255 && xQueuePeek(samples,&sample,0) && sample.at!=last && millis()-sample.at<250) {
      last=sample.at;
      const char *states[]={"DISARMED","DISARMED","ARMED","ARMED","BALANCING","STOPPED"};
      const char *phases[]={"WAIT","READY","SETTLING","VERIFY","ACTIVE","STOPPED"};
      char text[640];
      snprintf(text,sizeof text,
        "{\"type\":\"telemetry\",\"timestamp_ms\":%lu,\"angle_deg\":%.3f,\"target_deg\":0,\"angular_velocity_dps\":%.3f,\"state\":\"%s\",\"fixture_phase\":\"%s\",\"drive_enabled\":%s,\"zero_deg\":%.3f,\"resettable\":%s,\"reset_ready\":%s,\"stop_reason\":\"%s\",\"accel_pitch\":%s,\"pid_request_pct\":%.3f,\"applied_us\":%d,\"left_ticks\":%ld,\"right_ticks\":%ld,\"errL\":%lu,\"errR\":%lu,\"imu_only\":%s}",
        (unsigned long)last,sample.pitch,sample.rate,sample.armed?"ARMED":states[sample.state],
        sample.armed?"ARMED":phases[sample.state],sample.drive?"true":"false",sample.offset,
        sample.resettable?"true":"false",sample.ready?"true":"false",sample.reason,sample.rawPitch?"true":"false",
        sample.request,sample.appliedUs,sample.leftTicks,sample.rightTicks,sample.leftErrors,sample.rightErrors,sample.imuOnly?"true":"false");
      server.sendTXT(peer,text);
    }
    vTaskDelay(1);
  }
}

inline bool begin() {
  requests=xQueueCreate(1,sizeof(Request));
  stops=xQueueCreate(1,sizeof(Request));
  replies=xQueueCreate(3,sizeof(Reply));
  samples=xQueueCreate(1,sizeof(Sample));
  if (!requests || !stops || !replies || !samples) return false;
  WiFi.persistent(false);
  WiFi.setHostname(stationHost);
  if (!WiFi.mode(WIFI_STA)) return false;
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(false);
  Preferences store;
  if (!store.begin("balancelab",false)) return false;
  String password=store.getString("honor_psk","");
  SetupLine line;
  bool changed=false;
  while (true) {
    if (password.length()) {
      Serial.printf("Joining %s (2.4 GHz)...\n",stationName);
      WiFi.begin(stationName,password.c_str());
      const uint32_t start=millis();
      while (!WiFi.isConnected() && millis()-start<15000) delay(50);
      if (WiFi.isConnected()) break;
      WiFi.disconnect();
      Serial.println("Join failed. Check 2.4 GHz and password. Reset to retry stored settings.");
    }
    Serial.println("USB setup: send WIFI followed by a space and the hotspot password, or USB for serial only.");
    while (true) {
      if (!Serial.available()) { delay(10); continue; }
      auto result=line.feed(Serial.read());
      if (result==SetupLine::USB_ONLY) {
        store.end();
        WiFi.mode(WIFI_OFF);
        usbOnly=true;
        return false;
      }
      if (result==SetupLine::PASSWORD) {
        password=line.data+5;
        changed=true;
        break;
      }
      if (result==SetupLine::INVALID) Serial.println("Expected WIFI and 8-63 printable characters.");
    }
  }
  if (changed && !store.putString("honor_psk",password)) return false;
  privatePath=store.getString("ws_path","");
  if (changed || privatePath.length()!=33) {
    char key[34];
    snprintf(key,sizeof key,"/%08lx%08lx%08lx%08lx",(unsigned long)esp_random(),
      (unsigned long)esp_random(),(unsigned long)esp_random(),(unsigned long)esp_random());
    privatePath=key;
    if (!store.putString("ws_path",privatePath)) return false;
  }
  store.end();
  WiFi.setAutoReconnect(true);
  if (MDNS.begin(stationHost))
    Serial.printf("Dashboard URL: ws://%s.local:81%s\n",stationHost,privatePath.c_str());
  Serial.printf("IP fallback: ws://%s:81%s\n",WiFi.localIP().toString().c_str(),privatePath.c_str());
  static const char *headers[]={"Origin"};
  server.begin();
  server.onValidateHttpHeader([](String name,String value) {
    return !name.equalsIgnoreCase("Origin") || value=="http://127.0.0.1:5173" || value=="http://127.0.0.1:4173";
  },headers,1);
  server.onEvent(event);
  return xTaskCreatePinnedToCore(network,"pid-ws",8192,nullptr,1,nullptr,0)==pdPASS;
}

// Only the control task touches the controller and interlock.
inline void service(Balance &b,Interlock &g,bool serialBusy) {
  const uint32_t lastPong=pong.load();
  if (lost(owner,live.load(),lastPong,millis())) g.stop("wifi_loss");
  const bool echoSeen=seenEcho.load();
  const uint32_t lastEcho=echo.load();
  const bool fresh=dashboardEchoFresh(echoSeen,lastEcho,millis());
  if (emergency.exchange(false)) g.stop("estop");
  trial.check(g,millis());
  if (owner && motionPending(trial.armed,g.state) && !fresh) g.stop("dashboard_loss");
  Request req;
  if (xQueueReceive(stops,&req,0) || xQueueReceive(requests,&req,0)) {
    const char *error=needsDashboardEcho(req) && !fresh ? "Keep this dashboard tab visible and wait for live readings before arming or starting" :
      trial.apply(req,b,g,live.load(),millis(),serialBusy);
    if (!error && !req.stop) owner=req.session;
    Reply reply{req.session,req.id,error};
    if (!xQueueSend(replies,&reply,0)) g.stop("wifi_queue");
  }
}
}
