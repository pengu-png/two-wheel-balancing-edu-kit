export const cppExamples = {
  'PD check': `float update(const RobotState& s) {
    return 3.84f * s.pitch_deg
         + 0.336f * s.rate_deg_s;
}`,
  'Bang-bang': `float update(const RobotState& s) {
    const float deadband = 1.0f;
    if (s.pitch_deg > deadband) return 20.0f;
    if (s.pitch_deg < -deadband) return -20.0f;
    return 0.0f;
}`,
  'State feedback': `float update(const RobotState& s) {
    return 3.84f * s.pitch_deg
         + 0.336f * s.rate_deg_s
         + 0.5f * s.position_m
         + 0.2f * s.speed_m_s;
}`,
  'Cascaded': `float update(const RobotState& s) {
    const float targetSpeed = 0.0f;
    const float error = targetSpeed - s.speed_m_s;
    const float lean = clamp(4.0f * error, -6.0f, 6.0f);
    return 3.84f * (s.pitch_deg - lean)
         + 0.336f * s.rate_deg_s;
}`,
  'Fuzzy': `float update(const RobotState& s) {
    const float angle = s.pitch_deg / 6.0f;
    const float rate = s.rate_deg_s / 30.0f;
    const float forward = clamp(angle, 0, 1);
    const float back = clamp(-angle, 0, 1);
    const float rotatingForward = clamp(rate, 0, 1);
    const float rotatingBack = clamp(-rate, 0, 1);
    return 25 * (forward - back)
         + 10 * (rotatingForward - rotatingBack);
}`,
};

export function translationUnit(source:string) {
  return `struct RobotState {
    float pitch_deg, rate_deg_s, position_m, speed_m_s;
    float time_s, dt_s;
};
float clamp(float x, float low, float high) {
    return x < low ? low : x > high ? high : x;
}
#line 1 "controller.cpp"
${source}
#line 1 "adapter.cpp"
extern "C" float step(float pitch, float rate, float position, float speed, float time) {
    RobotState s{pitch, rate, position, speed, time, 0.005f};
    return update(s);
}
`;
}
