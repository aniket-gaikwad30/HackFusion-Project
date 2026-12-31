import { Routes, Route, BrowserRouter } from "react-router-dom";

import LandingPage from "./pages/LandingPage";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import NotFound from "./pages/NotFound";

import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/admin/AdminRoute";
import AdminLayout from "./layouts/AdminLayout";

import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminGrievances from "./pages/admin/AdminGrievances";
import AdminGrievanceDetail from "./pages/admin/AdminGrievanceDetail";
import AdminOfficers from "./pages/admin/AdminOfficers";
import AdminDepartments from "./pages/admin/AdminDepartments";
import AdminAnalytics from "./pages/admin/AdminAnalytics";
import AdminExtensionsHub from "./pages/admin/AdminExtensionsHub";
import AdminHotspots from "./pages/admin/AdminHotspots";

const App = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />

        <Route path="/login" element={<Login />} />

        <Route path="/signup" element={<Signup />} />

        {/* Citizen Protected Routes */}
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
        </Route>

        {/* Admin Protected Routes */}
        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route
              path="grievances"
              element={<AdminGrievances key="all" statusGroup="all" />}
            />
            <Route
              path="grievances/pending"
              element={<AdminGrievances key="pending" statusGroup="pending" />}
            />
            <Route
              path="grievances/review"
              element={<AdminGrievances key="review" statusGroup="review" />}
            />
            <Route
              path="grievances/resolved"
              element={<AdminGrievances key="resolved" statusGroup="resolved" />}
            />
            <Route
              path="grievances/escalated"
              element={<AdminGrievances key="escalated" statusGroup="escalated" />}
            />
            <Route path="grievances/:id" element={<AdminGrievanceDetail />} />
            <Route path="officers" element={<AdminOfficers />} />
            <Route path="departments" element={<AdminDepartments />} />
            <Route path="analytics" element={<AdminAnalytics />} />
            <Route path="hotspots" element={<AdminHotspots />} />
            <Route path="extensions" element={<AdminExtensionsHub />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
