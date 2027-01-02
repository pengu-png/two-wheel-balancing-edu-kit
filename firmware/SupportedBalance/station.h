#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>

namespace tuning {
constexpr char stationName[]="HONOR X9d1";
constexpr char stationHost[]="balancelab";

// Only accept complete setup lines at boot. Preserve spaces in the password.
struct SetupLine {
  char data[70]={};
  size_t n=0;
  bool invalid=false;
  enum Result { MORE, PASSWORD, USB_ONLY, INVALID };
  Result feed(char c) {
    if (c!='\n' && c!='\r') {
      if (c<' ' || c>'~' || n>=sizeof(data)-1) invalid=true;
      else data[n++]=c;
      return MORE;
    }
    data[n]=0;
    Result result=INVALID;
    if (!invalid && !n) result=MORE;
    else if (!invalid && !strcmp(data,"USB")) result=USB_ONLY;
    else if (!invalid && n>=13 && n<=68 && !strncmp(data,"WIFI ",5)) result=PASSWORD;
    n=0;
    invalid=false;
    return result;
  }
};

inline bool matchesPath(const char *path,const uint8_t *payload,size_t len) {
  return path && payload && len==33 && path[0]=='/' && strlen(path)==len &&
         !memcmp(path,payload,len);
}
}
