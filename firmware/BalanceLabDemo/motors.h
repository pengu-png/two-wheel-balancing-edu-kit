#pragma once
#include <esp_timer.h>
#include <atomic>

namespace motors {
constexpr uint8_t pins[] = {11, 12, 13, 14};
SemaphoreHandle_t lock;
esp_timer_handle_t timer;
int64_t lastWrite = 0;
std::atomic<bool> failed{false};
std::atomic<int> left{0}, right{0};

bool pairDuty(uint8_t a, uint8_t b, int duty) {
  const bool cleared = ledcWrite(duty >= 0 ? b : a, 0);
  return cleared && ledcWrite(duty >= 0 ? a : b, abs(duty));
}

void zero() {
  for (uint8_t pin : pins) {
    if (!ledcWrite(pin, 0)) failed = true;
  }
  left = right = 0;
  lastWrite = 0;
}

// Separate ESP timer task covers a stalled Arduino loop while the scheduler runs.
void checkDeadline(void*) {
  if (xSemaphoreTake(lock, 0) != pdTRUE) return;
  if (lastWrite && esp_timer_get_time() - lastWrite > 20000) {
    failed = true;
    zero();
  }
  xSemaphoreGive(lock);
}

bool begin() {
  lock = xSemaphoreCreateMutex();
  if (!lock) return false;
  for (uint8_t pin : pins) {
    if (!ledcAttach(pin, 10000, 8) || !ledcWrite(pin, 0)) return false;
  }
  esp_timer_create_args_t args{};
  args.callback = checkDeadline;
  args.name = "motor deadline";
  return esp_timer_create(&args, &timer) == ESP_OK && esp_timer_start_periodic(timer, 5000) == ESP_OK;
}

void write(int l, int r) {
  if (!lock) return;
  xSemaphoreTake(lock, portMAX_DELAY);
  if (failed || (!l && !r)) zero();
  else if (!pairDuty(11,12,l) || !pairDuty(13,14,r)) {
    failed = true;
    zero();
  } else {
    left = l;
    right = r;
    lastWrite = esp_timer_get_time();
  }
  xSemaphoreGive(lock);
}
}
