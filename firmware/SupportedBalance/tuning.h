#pragma once
#include "interlock.h"
#include <ArduinoJson.h>
#include <limits>

namespace tuning {
constexpr uint32_t dashboardEchoTimeoutMs=1000;
inline bool dashboardEchoFresh(bool seen, uint32_t stamp, uint32_t now) {
  return seen && now-stamp<dashboardEchoTimeoutMs;
}

inline bool lost(uint32_t owner, uint32_t live, uint32_t lastPong, uint32_t now) {
  return owner && (live!=owner || now-lastPong>=400);
}

struct Request {
  uint32_t session, id, at;
  bool stop;
  char gains[32];
  enum Action { PID, ZERO, ARM, START, RESET, ESTOP } action=PID;
};

inline bool needsDashboardEcho(const Request &req) {
  return !req.stop && (req.action==Request::ARM || req.action==Request::START);
}

inline bool motionPending(bool armed, Interlock::State state) {
  return (armed && state==Interlock::READY) || state==Interlock::SETTLING ||
         state==Interlock::VERIFY || state==Interlock::ACTIVE;
}

inline const char *decode(JsonDocument &doc, Request &req) {
  if (doc["type"] != "command" || !doc["id"].is<uint32_t>()) return "Invalid command";
  req.id = doc["id"].as<uint32_t>();
  auto action = doc["action"];
  req.stop = action == "estop" || action == "stop" || action == "disarm";
  if (action=="estop") req.action=Request::ESTOP;
  if (req.stop) return nullptr;
  if (action=="reset") { req.action=Request::RESET; return nullptr; }
  if (action == "zero") { req.action=Request::ZERO; return nullptr; }
  if (action == "arm") { req.action=Request::ARM; return nullptr; }
  if (action == "start") { req.action=Request::START; return nullptr; }
  if (action != "pid") return "Unsupported command. Reset physically with motor power off";
  req.action=Request::PID;
  auto params = doc["parameters"];
  const char *keys[] = {"kp","ki","kd"};
  const double limits[] = {80,10,15};
  double values[3];
  for (int i=0; i<3; ++i) {
    auto field = params[keys[i]];
    double v = field.as<double>();
    const double rounded=std::round(v*1000)/1000;
    // ArduinoJson can store decimal JSON numbers as float even when read as double.
    const double tolerance=2*std::numeric_limits<float>::epsilon()*v;
    if (!field.is<double>() || !(v>=0 && v<=limits[i]) || std::abs(rounded-v)>tolerance)
      return "Use numeric Kp 0-80, Ki 0-10, Kd 0-15, up to three decimals";
    values[i] = rounded==0 ? 0 : rounded;
  }
  snprintf(req.gains,sizeof req.gains,"%.3f %.3f %.3f",values[0],values[1],values[2]);
  return nullptr;
}

struct Trial {
  float offset=0;
  uint32_t stillAt=0, armedAt=0, pidSession=0;
  bool armed=false, still=false;

  void observe(uint32_t now, const Balance &b, bool quiet) {
    if (!quiet || !b.initialized || b.fault || std::abs(b.gyro)>=2) still=false;
    else if (!still) { still=true; stillAt=now; }
  }

  void observeRaw(uint32_t now, float accelPitch, float rate, bool quiet) {
    if (!quiet || std::abs(rate)>=2 || std::abs(accelPitch)>=1) still=false;
    else if (!still) { still=true; stillAt=now; }
  }

  void check(Interlock &g,uint32_t now) {
    if (armed && (now-armedAt>=15000 || g.state!=Interlock::READY || !still))
      g.finish("arm_expired_or_moved",now);
    if (g.state==Interlock::STOPPED) armed=false;
  }

  bool resetReady(const Interlock &g,uint32_t now) const {
    return g.state==Interlock::STOPPED && g.resettable && now-g.stoppedAt>=1000 &&
      still && now-stillAt>=1000;
  }

  const char *apply(const Request &req, Balance &b, Interlock &g,
                    uint32_t session, uint32_t now, bool serialBusy=false) {
    if (req.stop) {
      armed=false;
      if (req.action==Request::ESTOP || !session || session!=req.session ||
          pidSession!=session || serialBusy) g.stop("wireless_stop");
      else g.finish("wireless",now);
      return nullptr;
    }
    if (!session || session!=req.session || now-req.at>=250) return "Expired request";
    check(g,now);
    if (req.action==Request::RESET) {
      if (serialBusy || pidSession!=session || !resetReady(g,now))
        return "Reset requires a normal stop and one second upright and still";
      const uint32_t duration=g.activeMs;
      const bool imuOnly=g.imuOnly;
      g=Interlock{};
      g.imuOnly=imuOnly;
      g.activeMs=duration;
      g.since=now;
      armed=still=false;
      armedAt=stillAt=0;
      b.restart();
      return nullptr;
    }
    if (serialBusy || (g.state!=Interlock::WAIT && g.state!=Interlock::READY))
      return "Fixture locked. Check serial monitor and stop state";
    if (armed && req.action!=Request::START) return "Already armed";
    if (req.action==Request::PID) {
      if (!setGains(b,req.gains)) return "Invalid PID";
      pidSession=session;
      return nullptr;
    }
    if (!still || now-stillAt<1000) return "Hold the robot still for one second";
    if (req.action==Request::ZERO) {
      offset+=b.pitch;
      b.pitch=b.integral=b.request=0;
      g.state=Interlock::WAIT;
      g.since=now;
      still=false;
      return nullptr;
    }
    if (pidSession!=session) return "Apply PID from this connection first";
    if (g.state!=Interlock::READY || std::abs(b.pitch)>=1) return "Wait for READY";
    if (req.action==Request::ARM) {
      armed=true;
      armedAt=now;
      return nullptr;
    }
    if (req.action!=Request::START || !armed) return "Arm first";
    armed=false;
    g.state=Interlock::SETTLING;
    g.since=g.armedAt=now;
    return nullptr;
  }
};
}
