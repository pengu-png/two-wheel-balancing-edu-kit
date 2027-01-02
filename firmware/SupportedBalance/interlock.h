#pragma once
#include <cmath>
#include <cstring>
#include <cstdint>

struct Interlock {
  enum State { WAIT, READY, SETTLING, VERIFY, ACTIVE, STOPPED };
  State state = WAIT;
  const char *reason = "-";
  uint32_t since = 0, lastDrive = 0, armedAt = 0;
  bool tracking = false;
  bool resettable = false;
  uint32_t stoppedAt = 0;
  uint32_t activeMs=1200; // 0 means no time limit; Stop, faults and connection checks still apply.
  int direction = 0;
  bool imuOnly = false;

  bool continuous() const { return activeMs == 0; }
  bool wideLimits() const { return continuous() && !imuOnly; }
  bool continuousImuTrial(bool wirelessTrial) const {
    return imuOnly && continuous() && wirelessTrial;
  }
  static constexpr float pulseUsPerRequestUnit=12.5f;
  int pulseLimitUs(bool wirelessTrial) const {
    return continuousImuTrial(wirelessTrial) ? 300 : 187;
  }
  float requestLimit(bool wirelessTrial) const {
    return continuousImuTrial(wirelessTrial) ? pulseLimitUs(wirelessTrial)/pulseUsPerRequestUnit : 15.f;
  }
  float tiltLimit(bool wirelessTrial=false) const {
    return (wideLimits() || continuousImuTrial(wirelessTrial)) ? 22.f : 8.f;
  }
  float rateLimit() const { return wideLimits() ? 180.f : 70.f; }
  long travelLimit() const { return wideLimits() ? 10000 : 150; }

  int stop(const char *why) {
    if (state != STOPPED || resettable) reason = why;
    resettable = false;
    state = STOPPED;
    return 0;
  }

  // A fault or emergency stop always revokes a normal trial finish.
  int finish(const char *why, uint32_t now) {
    if (state == STOPPED) return 0;
    stop(why);
    stoppedAt = now;
    resettable = true;
    return 0;
  }

  // Motion-limit trips are recoverable only in continuous wireless DRIVE.
  int motionStop(const char *why, uint32_t now) {
    return wideLimits() ? finish(why, now) : stop(why);
  }

  // Signed microseconds high per 1 ms cycle. One run per reset.
  int tick(uint32_t now, bool pressed, float pitch, float rate, float request, bool quiet=true, bool wirelessTrial=false) {
    if (state == STOPPED) return 0;
    const float maxTilt=tiltLimit(wirelessTrial);
    if (!(std::abs(pitch)<maxTilt && std::abs(rate)<rateLimit() && std::isfinite(request)))
      return motionStop(std::abs(pitch)>=maxTilt
        ? (maxTilt==22.f ? "tilt_limit" : "filtered_8deg")
        : (wideLimits() ? "rate_limit" : "rate_70dps"), now);
    bool steady = std::abs(pitch)<1 && std::abs(rate)<5;
    switch (state) {
      case WAIT:
        if (pressed || !steady) since = now;
        else if (now-since >= 1000) state = READY;
        return 0;
      case READY:
        if (!steady) { state = WAIT; since = now; }
        return 0;
      case SETTLING:
        if (pressed) return stop("button");
        if (now-since<2000) return 0;
        state=VERIFY;
        since=now;
        tracking=false;
        [[fallthrough]];
      case VERIFY:
        if (pressed) return stop("button");
        // Never leave an unattended pending arm waiting indefinitely.
        if (now-armedAt>=5000) return finish("unstable_timeout",now);
        if (!steady || !quiet) {
          tracking=false;
          since=now;
        } else if (!tracking) {
          tracking=true;
          since=now;
        } else if (now-since>=1000) {
          state=ACTIVE;
          since=now;
        }
        return 0;
      case ACTIVE: {
        if (pressed) return stop("button");
        const uint32_t duration=imuOnly && !wirelessTrial ? 1200 : activeMs;
        if (duration && now-since>=duration) return wirelessTrial ? finish("timeout",now) : stop("timeout");
        if (std::abs(request)<.8f) return 0;
        {
          int sign = request>0 ? 1 : -1;
          if (direction && sign!=direction && now-lastDrive<15) return 0;
          direction = sign;
          lastDrive = now;
          return sign * int(std::min(float(pulseLimitUs(wirelessTrial)),std::abs(request)*pulseUsPerRequestUnit));
        }
      }
      default: return 0;
    }
  }
};


inline const char *poseFault(float norm, float angle, float y, bool continuous = false) {
  if (std::abs(norm-1.11f)>(continuous ? .39f : .18f))
    return continuous ? "norm_outside_0.72_1.50g" : "norm_outside_0.93_1.29g";
  if (std::abs(angle)>(continuous ? 30.f : 26.f))
    return continuous ? "accel_pitch_30deg" : "accel_pitch_26deg";
  if (std::abs(y)>(continuous ? .90f : .45f))
    return continuous ? "lateral_0.90g" : "lateral_0.45g";
  return nullptr;
}


#include "balance.h"

// Unsigned decimal, at most three fractional digits. No exponents or NaNs.
inline bool parseGain(const char *&p, float limit, float &out) {
  while (*p==' ') ++p;
  if (*p<'0' || *p>'9') return false;
  unsigned whole=0, fraction=0, scale=1;
  while (*p>='0' && *p<='9') {
    whole=whole*10+(*p++-'0');
    if (whole>limit) return false;
  }
  if (*p=='.') {
    ++p;
    while (*p>='0' && *p<='9') {
      if (scale==1000) return false;
      fraction=fraction*10+(*p++-'0');
      scale*=10;
    }
    if (scale==1) return false;
  }
  out=whole+float(fraction)/scale;
  return (*p==' ' || !*p) && out<=limit;
}

inline bool setGains(Balance &b,const char *p) {
  float kp,ki,kd;
  if (!parseGain(p,80,kp) || !parseGain(p,10,ki) || !parseGain(p,15,kd)) return false;
  while (*p==' ') ++p;
  if (*p) return false;
  b.kp=kp; b.ki=ki; b.kd=kd;
  b.integral=b.request=0;
  return true;
}

struct Link {
  const char *reply=nullptr;
  uint32_t beat=0, started=0;
  bool seen=false, status=false;
  char line[48]={};
  unsigned n=0;

  void check(Interlock &g, uint32_t now) {
    if (seen && now-beat>=400) {
      seen=false;
      if (g.state>=Interlock::SETTLING) g.stop("heartbeat");
    }
    if (n && now-started>=100) g.stop("partial");
  }

  void input(Balance &b, Interlock &g, uint32_t now, char c) {
    check(g,now); // A late beat cannot revive a timed-out run.
    if (c=='!') { g.stop("serial"); return; }
    if (c=='\n' || c=='\r') {
      if (!n) return;
      line[n]=0;
      n=0;
      if (!strcmp(line,"STOP")) g.stop("serial");
      else if (!strcmp(line,"STATUS")) status=true;
      else if (!strcmp(line,"HB")) { beat=now; seen=true; }
      else if (!strcmp(line,"PID?")) reply="PID";
      else if (!strncmp(line,"PID ",4)) {
        if (g.state!=Interlock::READY && g.state!=Interlock::WAIT) {
          reply="ERR locked";
          g.stop("pid_locked");
        } else if (!setGains(b,line+4)) {
          reply="ERR invalid";
        } else {
          reply="OK PID";
        }
      }
      else if (!strcmp(line,"ARM")) {
        if (g.state!=Interlock::READY || !seen || now-beat>=200) {
          g.stop("arm_rejected");
        } else {
          g.state=Interlock::SETTLING;
          g.since=g.armedAt=now;
        }
      } else g.stop("command");
      return;
    }
    if (n>=sizeof(line)-1 || c<' ' || c>'~') { g.stop("command"); return; }
    if (!n) started=now;
    line[n++]=c;
  }
};

inline bool gateTest() {
  Interlock g;
  Link link;
  Balance b;
  auto send=[&](uint32_t t,const char *p) {
    while (*p) link.input(b,g,t,*p++);
  };
  auto run=[&](uint32_t t,float angle=0,bool quiet=true) {
    return g.tick(t,false,angle,0,1.5f*angle,quiet);
  };
  b.integral=1;
  send(10,"PID 2.25 0.1 0.125\r\n");
  if (b.kp!=2.25f || b.ki!=0.1f || b.kd!=.125f || b.integral!=0) return false;
  for (const char *bad : {"PID 1 0 15.001\n","PID 1 11 0\n","PID 81 0 0\n",
                          "PID nan 0 0\n","PID 1 -1 0\n","PID 1 0\n","PID 1 0 0 extra\n"}) {
    send(20,bad);
    if (strcmp(link.reply,"ERR invalid") || b.kp!=2.25f || b.kd!=.125f) return false;
  }
  send(30,"PID?\n");
  if (strcmp(link.reply,"PID")) return false;
  run(1000);
  auto ready=g;
  send(1001,"ARM\n");
  if (g.state!=Interlock::STOPPED) return false;
  g=ready;
  send(1010,"HB\r\nSTATUS\nARM\n");
  if (!link.status || g.state!=Interlock::SETTLING) return false;
  auto settling=g;
  send(1410,"HB\nARM\n");
  if (strcmp(g.reason,"heartbeat")) return false;
  g=settling;
  if (run(3009,5) || g.state!=Interlock::SETTLING) return false;
  run(3010);
  if (g.state!=Interlock::VERIFY) return false;
  run(3900,0,false); run(4000); run(4999);
  if (g.state!=Interlock::VERIFY) return false;
  run(5000);
  if (g.state!=Interlock::ACTIVE) return false;
  auto active=g;
  link=Link{};
  send(5000,"PID 3 0 0\n");
  if (g.state!=Interlock::STOPPED || b.kp!=2.25f || strcmp(g.reason,"pid_locked")) return false;
  g=active;
  if (run(5100,4)!=75 || run(5105,-4) || run(5120,-4)!=-75) return false;
  if (g.tick(5600,true,2,0,15) || g.state!=Interlock::STOPPED) return false;
  g=active;
  if (run(6200,2) || g.state!=Interlock::STOPPED) return false;
  g=active;
  if (run(5100,8) || strcmp(g.reason,"filtered_8deg")) return false;
  g=active;
  link=Link{};
  send(5000,"HB\n");
  send(5100,"STOP\n");
  return g.state==Interlock::STOPPED && !strcmp(g.reason,"serial");
}
