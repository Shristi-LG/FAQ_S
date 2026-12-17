import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Page0_Overview from './pages/Page0_Overview';
import Page1_FAQ from './pages/Page1_FAQ';
import Page2_Forum from './pages/Page2_Forum';
import Login from './pages/Login';
import FaqDetail from './pages/FaqDetail';
import QueryThread from './pages/QueryThread';
import Saved from './pages/Saved';
import Leaderboard from './pages/Leaderboard';
import Profile from './pages/Profile';
import Notifications from './pages/Notifications';
import Account from './pages/Account';
import Golden from './pages/Golden';
import GoldenTicketDetail from './pages/GoldenTicketDetail';
import FaqReview from './pages/FaqReview';
import Support from './pages/Support';
import KnowledgeView from './pages/KnowledgeView';
import Welcome from './pages/Welcome';
import SupportNew from './pages/SupportNew';
import SupportTicket from './pages/SupportTicket';

// Admin (charts, many sections) is loaded on demand to keep the public bundle small.
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));

const Loading = () => (
  <div className="min-h-screen flex items-center justify-center">
    <span className="material-symbols-outlined text-4xl text-ink-200 animate-spin">refresh</span>
  </div>
);

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
      <Routes>
        <Route path='/' element={<Navigate to='/faq' replace />} />
        <Route path='/overview' element={<Page0_Overview />} />
        <Route path='/faq' element={<Page1_FAQ />} />
        <Route path='/welcome' element={<Welcome />} />
        <Route path='/knowledge/:id' element={<KnowledgeView />} />
        <Route path='/support' element={<Support />} />
        <Route path='/support/new' element={<SupportNew />} />
        <Route path='/support/:id' element={<SupportTicket />} />
        <Route path='/faq/review' element={<FaqReview />} />
        <Route path='/faq/:id' element={<FaqDetail />} />
        <Route path='/forum' element={<Page2_Forum />} />
        <Route path='/forum/q/:id' element={<QueryThread />} />
        <Route path='/saved' element={<Saved />} />
        <Route path='/leaderboard' element={<Leaderboard />} />
        <Route path='/u/:id' element={<Profile />} />
        <Route path='/notifications' element={<Notifications />} />
        <Route path='/account' element={<Account />} />
        <Route path='/golden' element={<Golden />} />
        <Route path='/golden/ticket/:id' element={<GoldenTicketDetail />} />
        <Route path='/login' element={<Login />} />
        <Route path='/admin' element={<AdminDashboard />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
