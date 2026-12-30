
import { useState } from "react";
import { useNavigate } from "react-router-dom";

const initialComplaints = [
  {
    id: "CMP102345",
    title: "Unable to login to account",
    category: "Technical Issue",
    description: "Unable to access my account.",
    status: "In Progress",
    date: "22 Dec 2026",
  },
  {
    id: "CMP102346",
    title: "Payment confirmation issue",
    category: "Payment Issue",
    description: "Payment completed but confirmation not received.",
    status: "Resolved",
    date: "20 Dec 2026",
  },
  {
    id: "CMP102347",
    title: "Delayed service response",
    category: "Service Issue",
    description: "Waiting for service response.",
    status: "Under Review",
    date: "19 Dec 2026",
  },
];

const statuses = [
  "Submitted",
  "Under Review",
  "In Progress",
  "Resolved",
];

const menuItems = [
  { id: "overview", icon: "▦", label: "Overview" },
  { id: "submit", icon: "＋", label: "New Complaint" },
  { id: "track", icon: "⌕", label: "Track Complaint" },
  { id: "history", icon: "▤", label: "Complaint History" },
];

const getStatusStyle = (status) => {
  const styles = {
    Submitted: "bg-slate-100 text-slate-600",
    "Under Review": "bg-amber-100 text-amber-700",
    "In Progress": "bg-blue-100 text-blue-700",
    Resolved: "bg-emerald-100 text-emerald-700",
  };

  return styles[status] || styles.Submitted;
};

const ComplaintTracker = () => {
  const navigate = useNavigate();

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  })();

  const [complaints, setComplaints] = useState(initialComplaints);
  const [activeTab, setActiveTab] = useState("overview");
  const [searchId, setSearchId] = useState("");
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    title: "",
    category: "",
    description: "",
  });

  const resolved = complaints.filter(c => c.status === "Resolved").length;
  const progress = complaints.filter(c => c.status === "In Progress").length;
  const pending = complaints.filter(c =>
    ["Submitted", "Under Review"].includes(c.status)
  ).length;

  const stats = [
    { title: "Total Complaints", value: complaints.length, icon: "▤", color: "bg-blue-50 text-blue-600" },
    { title: "Pending", value: pending, icon: "◷", color: "bg-orange-50 text-orange-600" },
    { title: "In Progress", value: progress, icon: "↻", color: "bg-purple-50 text-purple-600" },
    { title: "Resolved", value: resolved, icon: "✓", color: "bg-emerald-50 text-emerald-600" },
  ];

  const changeTab = (tab) => {
    setActiveTab(tab);
    setError("");
    setSuccess("");
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    const newComplaint = {
      id: "CMP" + Date.now().toString().slice(-8),
      title: form.title,
      category: form.category,
      description: form.description,
      status: "Submitted",
      date: new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
    };

    setComplaints(prev => [newComplaint, ...prev]);
    setSelectedComplaint(newComplaint);
    setSearchId(newComplaint.id);

    setForm({
      title: "",
      category: "",
      description: "",
    });

    setSuccess("Complaint submitted successfully!");
    setActiveTab("track");
  };

  const handleTrack = (id = searchId) => {
    const found = complaints.find(
      c => c.id.toLowerCase() === id.trim().toLowerCase()
    );

    if (found) {
      setSelectedComplaint(found);
      setSearchId(found.id);
      setError("");
      setSuccess("");
    } else {
      setSelectedComplaint(null);
      setError("Complaint ID not found. Please check and try again.");
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex">

      {/* SIDEBAR */}
      <aside className="hidden lg:flex w-64 bg-[#101b35] text-white fixed inset-y-0 left-0 flex-col z-30">

        <div className="h-24 flex items-center gap-3 px-7 border-b border-slate-700">
          <div className="w-11 h-11 rounded-xl bg-blue-600 flex items-center justify-center text-2xl font-bold">
            C
          </div>
          <div>
            <h2 className="text-xl font-bold">CareDesk<span className="text-blue-400">.</span></h2>
            <p className="text-[9px] tracking-[2px] text-slate-400">SUPPORT PORTAL</p>
          </div>
        </div>

        <p className="px-7 pt-9 pb-4 text-[10px] tracking-widest font-bold text-slate-500">
          MENU
        </p>

        <nav className="px-3 space-y-2">
          {menuItems.map(item => (
            <button
              key={item.id}
              onClick={() => changeTab(item.id)}
              className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-lg text-sm transition ${
                activeTab === item.id
                  ? "bg-blue-600 text-white shadow-lg"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              <span className="text-xl">{item.icon}</span>
              {item.label}
              {activeTab === item.id && (
                <span className="ml-auto text-xl">›</span>
              )}
            </button>
          ))}
        </nav>

        <div className="mt-auto p-4">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center mb-3">
              ?
            </div>
            <h3 className="font-semibold text-sm">Need help?</h3>
            <p className="text-xs text-slate-400 mt-2 leading-5">
              Our support team is ready to assist you.
            </p>
            <button
              onClick={() => navigate("/dashboard")}
              className="text-blue-400 text-xs font-semibold mt-4"
            >
              Contact Support →
            </button>
          </div>

          <button
            onClick={() => navigate("/dashboard")}
            className="text-slate-400 text-xs mt-5 px-2 hover:text-white"
          >
            ← Back to Dashboard
          </button>
        </div>
      </aside>

      {/* MAIN */}
      <main className="w-full lg:ml-64 min-w-0">

        {/* HEADER */}
        <header className="h-20 bg-white border-b border-slate-200 flex items-center justify-between px-5 md:px-9">

          <div>
            <p className="text-[9px] tracking-widest text-slate-400 font-bold">
              PORTAL / COMPLAINT MANAGEMENT
            </p>
            <h2 className="font-bold text-lg mt-1">Complaint Center</h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              {(user?.name || "U").charAt(0).toUpperCase()}
            </div>

            <div className="hidden sm:block">
              <p className="text-xs font-bold">{user?.name || "User"}</p>
              <p className="text-[10px] text-slate-400">Customer Account</p>
            </div>

            <button
              onClick={logout}
              className="border border-red-100 bg-red-50 text-red-600 px-3 py-2 rounded-lg text-xs font-semibold hover:bg-red-100"
            >
              Logout
            </button>
          </div>
        </header>

        <div className="max-w-[1500px] mx-auto p-5 md:p-9 pb-28 lg:pb-9">

          {/* WELCOME */}
          <section className="flex flex-col md:flex-row md:items-center justify-between gap-5 mb-8">
            <div>
              <p className="text-blue-600 text-[10px] font-bold tracking-widest">
                CUSTOMER SUPPORT PORTAL
              </p>
              <h1 className="text-2xl md:text-3xl font-bold text-slate-800 mt-2">
                Hello, {user?.name || "there"} 👋
              </h1>
              <p className="text-slate-500 text-sm mt-2">
                Manage your complaints and track every update.
              </p>
            </div>

            <button
              onClick={() => changeTab("submit")}
              className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-5 py-3 text-sm font-semibold shadow-md shadow-blue-100"
            >
              + New Complaint
            </button>
          </section>

          {/* STATS */}
          <section className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-7">
            {stats.map(stat => (
              <div key={stat.title} className="bg-white border border-slate-200 rounded-xl p-4 md:p-5 flex items-center gap-3 md:gap-4 shadow-sm">
                <div className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-2xl ${stat.color}`}>
                  {stat.icon}
                </div>
                <div className="min-w-0">
                  <p className="text-slate-500 text-xs">{stat.title}</p>
                  <h2 className="text-2xl font-bold mt-1">{stat.value}</h2>
                </div>
              </div>
            ))}
          </section>

          {/* OVERVIEW */}
          {activeTab === "overview" && (
            <>
              <section className="grid grid-cols-1 xl:grid-cols-5 gap-5 mb-7">

                <div className="xl:col-span-3 min-h-60 rounded-2xl bg-gradient-to-r from-blue-800 to-blue-500 text-white p-7 md:p-9 relative overflow-hidden flex items-center">
                  <div className="relative z-10 max-w-md">
                    <p className="text-blue-100 text-[10px] font-bold tracking-widest">
                      WE ARE HERE FOR YOU
                    </p>
                    <h2 className="text-2xl md:text-3xl font-bold mt-4 leading-tight">
                      Your concerns deserve attention.
                    </h2>
                    <p className="text-blue-100 text-sm mt-3 leading-6">
                      Raise your concern and let our team help you find the right solution.
                    </p>
                    <button
                      onClick={() => changeTab("submit")}
                      className="bg-white text-blue-700 rounded-lg px-5 py-3 mt-6 text-xs font-bold hover:bg-blue-50"
                    >
                      Submit a Complaint →
                    </button>
                  </div>
                  <div className="absolute -right-8 -bottom-20 text-[260px] font-black text-white/10">
                    C
                  </div>
                </div>

                <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                  <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-2xl">
                    ⌕
                  </div>
                  <h3 className="font-bold text-lg mt-4">Track Your Complaint</h3>
                  <p className="text-slate-500 text-xs mt-2 leading-5">
                    Enter your reference ID to see the latest progress.
                  </p>

                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      changeTab("track");
                      handleTrack();
                    }}
                    className="mt-5 space-y-3"
                  >
                    <input
                      value={searchId}
                      onChange={e => setSearchId(e.target.value)}
                      placeholder="Enter Complaint ID"
                      required
                      className="w-full border border-slate-200 bg-slate-50 rounded-lg p-3 text-sm outline-none focus:border-blue-500"
                    />
                    <button className="w-full bg-slate-900 hover:bg-blue-600 text-white rounded-lg py-3 text-xs font-bold">
                      Track Status →
                    </button>
                  </form>
                </div>
              </section>

              <ComplaintTable
                complaints={complaints.slice(0, 4)}
                onView={item => {
                  setSelectedComplaint(item);
                  setSearchId(item.id);
                  changeTab("track");
                }}
              />

              <div className="text-right mt-4">
                <button
                  onClick={() => changeTab("history")}
                  className="text-blue-600 font-semibold text-xs"
                >
                  View All Complaints →
                </button>
              </div>
            </>
          )}

          {/* SUBMIT FORM */}
          {activeTab === "submit" && (
            <section className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-9">

              <div className="flex justify-between items-center mb-8">
                <div>
                  <h2 className="text-xl font-bold">Submit a Complaint</h2>
                  <p className="text-xs text-slate-500 mt-2">
                    Fill in the information to register your concern.
                  </p>
                </div>
                <div className="hidden sm:flex w-12 h-12 rounded-xl bg-blue-50 text-blue-600 items-center justify-center text-2xl">
                  ✎
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    Complaint Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    value={form.title}
                    onChange={e => setForm({ ...form, title: e.target.value })}
                    placeholder="Briefly describe your issue"
                    className="w-full border border-slate-200 bg-slate-50 rounded-lg px-4 py-3 text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    Complaint Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={form.category}
                    onChange={e => setForm({ ...form, category: e.target.value })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-lg px-4 py-3 text-sm outline-none focus:border-blue-500"
                  >
                    <option value="">Select a category</option>
                    <option>Technical Issue</option>
                    <option>Service Issue</option>
                    <option>Payment Issue</option>
                    <option>Account Issue</option>
                    <option>Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-2">
                    Description <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    required
                    rows="6"
                    value={form.description}
                    onChange={e => setForm({ ...form, description: e.target.value })}
                    placeholder="Provide complete details about your complaint..."
                    className="w-full border border-slate-200 bg-slate-50 rounded-lg px-4 py-3 text-sm outline-none resize-y focus:border-blue-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-2">
                    Please provide enough details to help us understand your concern.
                  </p>
                </div>

                <div className="bg-blue-50 text-blue-700 p-4 rounded-lg text-xs leading-5">
                  ⓘ Your complaint will receive a unique reference ID after submission.
                </div>

                <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => changeTab("overview")}
                    className="border border-slate-200 rounded-lg px-6 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-6 py-3 text-sm font-semibold"
                  >
                    Submit Complaint →
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* TRACK COMPLAINT */}
          {activeTab === "track" && (
            <section className="max-w-4xl mx-auto space-y-5">

              <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-sm">
                <h2 className="text-xl font-bold">Track Your Complaint</h2>
                <p className="text-xs text-slate-500 mt-2">
                  Find the latest update using your complaint ID.
                </p>

                <form
                  onSubmit={e => {
                    e.preventDefault();
                    handleTrack();
                  }}
                  className="flex flex-col sm:flex-row gap-3 mt-6"
                >
                  <input
                    value={searchId}
                    onChange={e => setSearchId(e.target.value)}
                    placeholder="Enter Complaint ID e.g. CMP102345"
                    required
                    className="flex-1 border border-slate-200 bg-slate-50 rounded-lg px-4 py-3 text-sm outline-none focus:border-blue-500"
                  />
                  <button className="bg-blue-600 hover:bg-blue-700 text-white px-7 py-3 rounded-lg text-sm font-semibold">
                    Track Complaint →
                  </button>
                </form>

                {error && (
                  <p className="text-red-600 text-xs mt-4">{error}</p>
                )}
                {success && (
                  <p className="text-emerald-600 text-xs mt-4">{success}</p>
                )}
              </div>

              {selectedComplaint && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-sm">

                  <div className="flex flex-col sm:flex-row sm:justify-between gap-4 border-b border-slate-100 pb-6">
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold tracking-widest">
                        COMPLAINT REFERENCE
                      </p>
                      <h2 className="text-2xl text-blue-600 font-bold mt-2">
                        {selectedComplaint.id}
                      </h2>
                      <p className="text-sm text-slate-500 mt-2">
                        {selectedComplaint.title}
                      </p>
                    </div>

                    <span className={`h-fit w-fit px-4 py-2 rounded-full text-xs font-bold ${getStatusStyle(selectedComplaint.status)}`}>
                      {selectedComplaint.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-5 py-6 border-b border-slate-100">
                    <div>
                      <p className="text-xs text-slate-400">Category</p>
                      <p className="text-sm font-semibold mt-2">{selectedComplaint.category}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Submitted On</p>
                      <p className="text-sm font-semibold mt-2">{selectedComplaint.date}</p>
                    </div>
                  </div>

                  <div className="py-7">
                    <h3 className="font-bold text-base mb-8">Complaint Progress</h3>

                    <div className="flex items-start">
                      {statuses.map((status, index) => {
                        const current = statuses.indexOf(selectedComplaint.status);
                        const completed = index <= current;

                        return (
                          <div key={status} className="flex-1 flex flex-col items-center relative">
                            {index !== statuses.length - 1 && (
                              <div className={`absolute top-4 left-1/2 w-full h-1 ${
                                index < current ? "bg-emerald-500" : "bg-slate-200"
                              }`} />
                            )}

                            <div className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                              completed
                                ? "bg-emerald-500 text-white"
                                : "bg-slate-100 text-slate-400"
                            }`}>
                              {completed ? "✓" : index + 1}
                            </div>

                            <p className={`text-[10px] sm:text-xs text-center mt-3 font-semibold ${
                              completed ? "text-emerald-600" : "text-slate-400"
                            }`}>
                              {status}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-100 p-5 rounded-xl">
                    <p className="text-[10px] font-bold text-slate-400 tracking-widest">
                      COMPLAINT DESCRIPTION
                    </p>
                    <p className="text-sm text-slate-600 mt-3 leading-6">
                      {selectedComplaint.description}
                    </p>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* HISTORY */}
          {activeTab === "history" && (
            <ComplaintTable
              complaints={complaints}
              onView={item => {
                setSelectedComplaint(item);
                setSearchId(item.id);
                changeTab("track");
              }}
            />
          )}

          <footer className="border-t border-slate-200 mt-12 pt-6 flex flex-col sm:flex-row justify-between gap-2 text-[10px] text-slate-400">
            <p>© 2026 CareDesk. All rights reserved.</p>
            <p>Customer Complaint Management Portal</p>
          </footer>
        </div>
      </main>

      {/* MOBILE NAVIGATION */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-40 grid grid-cols-4 py-2 shadow-lg">
        {menuItems.map(item => (
          <button
            key={item.id}
            onClick={() => changeTab(item.id)}
            className={`flex flex-col items-center gap-1 py-2 ${
              activeTab === item.id ? "text-blue-600" : "text-slate-400"
            }`}
          >
            <span className="text-xl">{item.icon}</span>
            <span className="text-[9px] font-semibold">
              {item.id === "submit" ? "Submit" : item.id === "history" ? "History" : item.label}
            </span>
          </button>
        ))}
      </nav>

    </div>
  );
};

const ComplaintTable = ({ complaints, onView }) => (
  <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
    <div className="p-5 md:p-6 flex justify-between items-center gap-3">
      <div>
        <h2 className="font-bold text-base">Complaint History</h2>
        <p className="text-xs text-slate-400 mt-2">
          View your submitted complaints and their status.
        </p>
      </div>
      <span className="text-blue-600 bg-blue-50 rounded-lg px-3 py-2 text-xs font-bold whitespace-nowrap">
        {complaints.length} Records
      </span>
    </div>

    <div className="overflow-x-auto">
      <table className="w-full text-left whitespace-nowrap">
        <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
          <tr>
            <th className="px-5 py-4">Complaint ID</th>
            <th className="px-5 py-4">Title</th>
            <th className="px-5 py-4">Category</th>
            <th className="px-5 py-4">Date</th>
            <th className="px-5 py-4">Status</th>
            <th className="px-5 py-4">Action</th>
          </tr>
        </thead>

        <tbody>
          {complaints.map(item => (
            <tr key={item.id} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="px-5 py-4 text-blue-600 font-bold text-xs">{item.id}</td>
              <td className="px-5 py-4 text-xs font-semibold">{item.title}</td>
              <td className="px-5 py-4 text-xs text-slate-500">{item.category}</td>
              <td className="px-5 py-4 text-xs text-slate-500">{item.date}</td>
              <td className="px-5 py-4">
                <span className={`px-3 py-1.5 rounded-full text-[10px] font-bold ${getStatusStyle(item.status)}`}>
                  {item.status}
                </span>
              </td>
              <td className="px-5 py-4">
                <button
                  onClick={() => onView(item)}
                  className="text-blue-600 text-xs font-bold hover:underline"
                >
                  View →
                </button>
              </td>
            </tr>
          ))}

          {complaints.length === 0 && (
            <tr>
              <td colSpan="6" className="text-center p-10 text-sm text-slate-400">
                No complaints found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  </section>
);

export default ComplaintTracker;
