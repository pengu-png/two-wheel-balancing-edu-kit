#pragma once
#include <Preferences.h>
#include "drive.h"

struct Commissioning {
  int left, right, limit;
  float kp, ki, kd;
};

inline bool saveSetup(const Drive& drive) {
  if (!drive.limit || drive.state != Drive::Disarmed) return false;
  Preferences store;
  if (!store.begin("balancelab", false)) return false;
  const Commissioning data{drive.left, drive.right, drive.limit, drive.maxP, drive.maxI, drive.maxD};
  return store.putBytes("drive-v1", &data, sizeof(data)) == sizeof(data);
}

inline bool restoreSetup(Drive& drive) {
  Preferences store;
  Commissioning data{};
  return store.begin("balancelab", true) &&
         store.getBytes("drive-v1", &data, sizeof(data)) == sizeof(data) &&
         drive.configure(data.left, data.right, data.limit, data.kp, data.ki, data.kd);
}

inline bool clearSetup() {
  Preferences store;
  return store.begin("balancelab", false) &&
         (!store.isKey("drive-v1") || store.remove("drive-v1"));
}
