
import { useNavigate, Link } from "react-router-dom";
import Chatbot from "../components/Chatbot";
import CitizenCasesPanel from "../components/CitizenCasesPanel";

const Dashboard = () => {
  const navigate = useNavigate();

  // Get logged-in user
  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch (error) {
      console.error("Invalid user data:", error);
      return null;
    }
  })();

  // Logout handler
  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-gray-100 p-6 md:p-10">

      {/* Header */}
      <header className="flex items-center justify-between flex-wrap gap-4">

        {/* Logo and Brand */}
        <div className="flex items-center gap-3">
          <img
            src="/logo.jpeg"
            alt="SAMADHAN AI Logo"
            className="h-12 w-12 object-contain rounded-2xl"
          />

          <span className="text-xl font-bold text-slate-800">
            SAMADHAN AI
          </span>
        </div>

        {/* Navigation Actions */}
        <div className="flex items-center gap-3">

          {user?.role === "ADMIN" && (
            <Link
              to="/admin"
              className="bg-slate-900 text-white px-5 py-2 rounded-lg hover:bg-slate-800 transition"
            >
              Admin Panel
            </Link>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="bg-red-600 text-white px-5 py-2 rounded-lg hover:bg-red-700 transition"
          >
            Logout
          </button>

        </div>
      </header>

      {/* Dashboard Title */}
      <div className="mt-10 flex justify-center">
        <h1 className="text-5xl font-bold text-slate-900">
          Dashboard
        </h1>
      </div>

      {/* User Information */}
      <div className="mt-8 bg-white p-8 rounded-xl shadow">

        <h2 className="text-2xl font-semibold text-slate-800">
          Welcome, {user?.name || "Citizen"}!
        </h2>

        <p className="text-gray-600 mt-3">
          Email: {user?.email || "Not available"}
        </p>

        <p className="text-green-600 mt-5">
          You are logged in successfully.
        </p>

      </div>

      {/* AI Chatbot */}
      <div className="mt-8">
        <Chatbot />
      </div>

      {/* Citizen Complaints */}
      <div className="mt-8">
        <CitizenCasesPanel />
      </div>

    </div>
  );
};


export default Dashboard;
