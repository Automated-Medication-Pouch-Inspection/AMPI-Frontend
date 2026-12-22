import { useOutletContext } from 'react-router-dom';
import type { AdminOverview } from './types';

/** 콘솔 화면이 함께 쓰는 장비 현황. AdminLayout이 불러와서 넘긴다. */
export function useAdminOverview() { return useOutletContext<AdminOverview>(); }
