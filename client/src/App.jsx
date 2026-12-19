import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import RequireRole from './components/RequireRole';
import Home from './pages/Home';
import Events from './pages/Events';
import EventDetails from './pages/EventDetails';
import SignIn from './pages/SignIn';
import Register from './pages/Register';
import ParticipantDashboard from './pages/ParticipantDashboard';
import MyProfile from './pages/MyProfile';
import OrganizerDashboard from './pages/OrganizerDashboard';
import ManageEvents from './pages/ManageEvents';
import AdminDashboard from './pages/AdminDashboard';
import Users from './pages/Users';
import Teams from './pages/Teams';
import Notifications from './pages/Notifications';
import OrganizerEventEntries from './pages/OrganizerEventEntries';
import ParticipantStatements from './pages/ParticipantStatements';
import OrganizerProgram from './pages/OrganizerProgram';
import JudgeDashboard from './pages/JudgeDashboard';
import AdminTask3 from './pages/AdminTask3';
import Results from './pages/Results';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/events" element={<Events />} />
        <Route path="/events/:code" element={<EventDetails />} />
        <Route path="/results/:code" element={<Results />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="/register" element={<Register />} />

        <Route
          path="/dashboard"
          element={
            <RequireRole roles={['participant']}>
              <ParticipantDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/profile"
          element={
            <RequireRole roles={['participant']}>
              <MyProfile />
            </RequireRole>
          }
        />
        <Route
          path="/teams"
          element={
            <RequireRole roles={['participant']}>
              <Teams />
            </RequireRole>
          }
        />
        <Route
          path="/notifications"
          element={
            <RequireRole roles={['participant']}>
              <Notifications />
            </RequireRole>
          }
        />
        <Route
          path="/statements"
          element={
            <RequireRole roles={['participant']}>
              <ParticipantStatements />
            </RequireRole>
          }
        />
        <Route
          path="/organizer"
          element={
            <RequireRole roles={['organizer']}>
              <OrganizerDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/organizer/events"
          element={
            <RequireRole roles={['organizer']}>
              <ManageEvents />
            </RequireRole>
          }
        />
        <Route
          path="/organizer/events/:id/entries"
          element={
            <RequireRole roles={['organizer']}>
              <OrganizerEventEntries />
            </RequireRole>
          }
        />
        <Route
          path="/organizer/program"
          element={
            <RequireRole roles={['organizer']}>
              <OrganizerProgram />
            </RequireRole>
          }
        />
        <Route
          path="/judge"
          element={
            <RequireRole roles={['judge']}>
              <JudgeDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireRole roles={['admin']}>
              <AdminDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/admin/users"
          element={
            <RequireRole roles={['admin']}>
              <Users />
            </RequireRole>
          }
        />
        <Route
          path="/admin/task3"
          element={
            <RequireRole roles={['admin']}>
              <AdminTask3 />
            </RequireRole>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
