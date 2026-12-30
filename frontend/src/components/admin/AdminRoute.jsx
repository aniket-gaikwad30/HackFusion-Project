import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import API from "../../api/axios";
import { LoadingSpinner } from "./AdminUI";

const AdminRoute = () => {
  const token = localStorage.getItem("token");
  const [status, setStatus] = useState(token ? "checking" : "unauthenticated");

  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    API.get("/auth/me")
      .then(({ data }) => {
        if (cancelled) return;
        const user = data?.user;
        if (user) {
          localStorage.setItem("user", JSON.stringify(user));
        }
        if (user?.role === "ADMIN" && user?.isActive !== false) {
          setStatus("authorized");
        } else {
          setStatus("forbidden");
        }
      })
      .catch((error) => {
        if (cancelled) return;
        if (error.response?.status === 401) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          setStatus("unauthenticated");
        } else {
          setStatus("forbidden");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (status === "checking") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <LoadingSpinner label="Verifying administrator access..." />
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <Navigate to="/login" replace />;
  }

  if (status === "forbidden") {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
};

export default AdminRoute;
