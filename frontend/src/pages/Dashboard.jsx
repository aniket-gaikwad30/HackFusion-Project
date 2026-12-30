import { useNavigate, Link } from "react-router-dom";
import Chatbot from '../components/Chatbot';

const Dashboard = () => {

  const navigate = useNavigate();

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      return null;
    }
  })();

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");

    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-gray-100 p-10">

      <div className="flex justify-between items-center">

        <h1 className="text-3xl font-bold">
          Dashboard
        </h1>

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
            onClick={handleLogout}
            className="bg-red-600 text-white px-5 py-2 rounded-lg"
          >
            Logout
          </button>
        </div>

      </div>

      <div className="mt-10 bg-white p-8 rounded-xl shadow">

        <h2 className="text-2xl font-semibold">
          Welcome, {user?.name}!
        </h2>

        <p className="text-gray-600 mt-3">
          Email: {user?.email}
        </p>

        <p className="text-green-600 mt-5">
          You are logged in successfully.
        </p>

      </div>


      <Chatbot></Chatbot>

    </div>
  );
};

export default Dashboard;