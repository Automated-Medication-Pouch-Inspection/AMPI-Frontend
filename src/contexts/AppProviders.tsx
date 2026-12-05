import type { ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import koKR from 'antd/locale/ko_KR';
import { antdTheme } from '../styles/theme';

export function AppProviders({ children }: { children: ReactNode }) {
  return <ConfigProvider locale={koKR} theme={antdTheme}>{children}</ConfigProvider>;
}
