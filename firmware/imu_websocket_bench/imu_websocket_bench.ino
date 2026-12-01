#include <Arduino.h>
#include <Wire.h>
#include <math.h>

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error "Select an ESP32-S3 board in Arduino IDE for this pin allocation."
#endif

constexpr int kSdaPin = 8;
constexpr int kSclPin = 9;
constexpr uint32_t kI2cHz = 100000;
constexpr uint32_t kSampleIntervalMs = 50;
constexpr uint32_t kSensorRetryMs = 1000;
constexpr uint32_t kSerialIntervalMs = 500;

constexpr uint8_t kWhoAmI = 0x75;
constexpr uint8_t kPowerManagement = 0x6B;
constexpr uint8_t kGyroConfig = 0x1B;
constexpr uint8_t kAccelConfig = 0x1C;
constexpr uint8_t kAccelXHigh = 0x3B;

bool i2cReady = false;
uint8_t mpuAddress = 0;
uint32_t lastProbeMs = 0;
uint32_t lastSampleMs = 0;
uint32_t lastSerialMs = 0;

bool readRegisters(uint8_t address, uint8_t firstRegister, uint8_t* bytes, size_t length) {
  Wire.beginTransmission(address);
  Wire.write(firstRegister);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(address, length) != length) {
    return false;
  }
  for (size_t i = 0; i < length; ++i) {
    bytes[i] = static_cast<uint8_t>(Wire.read());
  }
  return true;
}

bool writeRegister(uint8_t address, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

uint8_t findMpu6050() {
  const uint8_t addresses[] = {0x68, 0x69};
  for (uint8_t address : addresses) {
    uint8_t identity = 0;
    if (!readRegisters(address, kWhoAmI, &identity, 1)) {
      continue;
    }
    if (identity != 0x68) {
      Serial.printf("Unexpected WHO_AM_I=0x%02X at I2C address 0x%02X\n", identity, address);
      continue;
    }
    if (writeRegister(address, kPowerManagement, 0x00) &&
        writeRegister(address, kGyroConfig, 0x00) &&
        writeRegister(address, kAccelConfig, 0x00)) {
      Serial.printf("MPU6050 ready at 0x%02X, WHO_AM_I=0x%02X\n", address, identity);
      return address;
    }
  }
  Serial.println("MPU6050 unavailable. Check 3V3, GND, SDA, SCL and AD0.");
  return 0;
}

int16_t readSigned16(const uint8_t* bytes) {
  const uint16_t packed = (static_cast<uint16_t>(bytes[0]) << 8) | bytes[1];
  return static_cast<int16_t>(packed);
}

void sampleSensor(uint32_t now) {
  if (!i2cReady) {
    return;
  }
  if (!mpuAddress) {
    if (now - lastProbeMs >= kSensorRetryMs) {
      lastProbeMs = now;
      mpuAddress = findMpu6050();
      lastSampleMs = now;
    }
    return;
  }
  if (now - lastSampleMs < kSampleIntervalMs) {
    return;
  }
  lastSampleMs = now;

  uint8_t sample[14];
  if (!readRegisters(mpuAddress, kAccelXHigh, sample, sizeof(sample))) {
    Serial.println("MPU6050 read failed. Pausing telemetry and retrying I2C.");
    mpuAddress = 0;
    lastProbeMs = now;
    return;
  }

  const float accelX = readSigned16(sample) / 16384.0f;
  const float accelY = readSigned16(sample + 2) / 16384.0f;
  const float accelZ = readSigned16(sample + 4) / 16384.0f;
  const float gyroY = readSigned16(sample + 10) / 131.0f;
  // Gravity-based bench pitch about +Y. Hold the sensor still at each test angle.
  const float pitch = atan2f(-accelX, sqrtf(accelY * accelY + accelZ * accelZ)) * RAD_TO_DEG;

  if (now - lastSerialMs >= kSerialIntervalMs) {
    lastSerialMs = now;
    Serial.printf("accel[g] X=%.2f Y=%.2f Z=%.2f | pitch=%.1f deg | gyro Y=%.1f deg/s\n",
                  accelX, accelY, accelZ, pitch, gyroY);
  }
}

void setup() {
  Serial.begin(115200);
  Serial.printf("\nMPU6050 bench test: SDA=GPIO%d, SCL=GPIO%d\n", kSdaPin, kSclPin);
  i2cReady = Wire.begin(kSdaPin, kSclPin, kI2cHz);
  if (i2cReady) {
    Wire.setTimeOut(20);
    mpuAddress = findMpu6050();
  } else {
    Serial.println("ESP32 I2C initialization failed. Check the board and pin selection.");
  }
  lastProbeMs = lastSampleMs = millis();

  Serial.println("Serial-only MPU6050 bench mode.");
}

void loop() {
  sampleSensor(millis());
  delay(1);
}
