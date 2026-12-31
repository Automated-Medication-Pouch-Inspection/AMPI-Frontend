import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { App } from './app/App';
import { AppProviders } from './contexts/AppProviders';
import './styles/global.css';

// 화면 목록은 App의 <Routes>에 있다. 데이터 라우터로 감싸야 저장하지 않은 입력이 있을 때 이동을 막는 useBlocker를 쓸 수 있다(S-04).
const router = createBrowserRouter([{ path: '*', element: <App /> }]);

// useTransitions={false}: 주소가 바뀌면 화면도 미루지 않고 바로 그린다. 기본값은 화면을 늦게 그려, 그 틈에 누른 것이나 도착한 응답이
// 이전 화면 기준으로 처리된다(통계에서 고른 날짜가 사라짐, 옮긴 탭에서 되돌아옴 등). 이동과 함께 바꾸는 상태도 startTransition으로 미루지 않는다.
createRoot(document.getElementById('root')!).render(<StrictMode><AppProviders><RouterProvider router={router} useTransitions={false} /></AppProviders></StrictMode>);
