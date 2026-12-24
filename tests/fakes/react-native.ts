export const Platform = { OS: (process.env.FAKE_OS ?? 'android') as 'android' | 'ios' };
export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
