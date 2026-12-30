import API from "../api/axios";

export const adminService = {
  // Dashboard & Analytics
  getDashboard: async () => {
    const { data } = await API.get("/admin/dashboard");
    return data;
  },

  getAnalytics: async () => {
    const { data } = await API.get("/admin/analytics");
    return data;
  },

  // Grievances
  getGrievances: async (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== "" && value !== null && value !== undefined)
    );
    const { data } = await API.get("/admin/grievances", { params: cleanParams });
    return data;
  },

  getGrievanceById: async (id) => {
    const { data } = await API.get(`/admin/grievances/${id}`);
    return data;
  },

  updateStatus: async (id, payload) => {
    const { data } = await API.patch(`/admin/grievances/${id}/status`, payload);
    return data;
  },

  updatePriority: async (id, payload) => {
    const { data } = await API.patch(`/admin/grievances/${id}/priority`, payload);
    return data;
  },

  assignGrievance: async (id, payload) => {
    const { data } = await API.patch(`/admin/grievances/${id}/assign`, payload);
    return data;
  },

  addNote: async (id, note) => {
    const { data } = await API.post(`/admin/grievances/${id}/notes`, { note });
    return data;
  },

  escalateGrievance: async (id, payload) => {
    const { data } = await API.post(`/admin/grievances/${id}/escalate`, payload);
    return data;
  },

  // Officers
  getOfficers: async () => {
    const { data } = await API.get("/admin/officers");
    return data;
  },

  createOfficer: async (payload) => {
    const { data } = await API.post("/admin/officers", payload);
    return data;
  },

  updateOfficer: async (id, payload) => {
    const { data } = await API.patch(`/admin/officers/${id}`, payload);
    return data;
  },

  // Departments
  getDepartments: async () => {
    const { data } = await API.get("/admin/departments");
    return data;
  },

  createDepartment: async (payload) => {
    const { data } = await API.post("/admin/departments", payload);
    return data;
  },

  updateDepartment: async (id, payload) => {
    const { data } = await API.patch(`/admin/departments/${id}`, payload);
    return data;
  },

  // Notifications
  getNotifications: async (params = {}) => {
    const { data } = await API.get("/admin/notifications", { params });
    return data;
  },

  markNotificationRead: async (id) => {
    const { data } = await API.patch(`/admin/notifications/${id}/read`);
    return data;
  },

  markAllNotificationsRead: async () => {
    const { data } = await API.patch("/admin/notifications/read-all");
    return data;
  },
};

export default adminService;
