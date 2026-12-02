import api from "./api-client.js";

export const TOKEN_KEY = "smart_chain_access_token";
export const USER_KEY = "smart_chain_user";

export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);

export function logout() {
  clearSession();
  location.replace("/login");
}

export function saveSession(token, user, username, remember = true) {
  clearSession();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(TOKEN_KEY, token);
  storage.setItem(USER_KEY, JSON.stringify({ ...user, username }));
}

function getSavedUser() {
  for (const storage of [localStorage, sessionStorage]) {
    try {
      const saved = storage.getItem(USER_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      storage.removeItem(USER_KEY);
    }
  }
  return null;
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
  sessionStorage.removeItem("smart_chain_store_id");
}

export async function getCurrentUser() {
  if (!getToken()) {
    if (location.search.includes("preview=1")) {
      return { id: 0, role: "admin", store_id: null, username: "Bản xem trước" };
    }
    return null;
  }
  try {
    const { data } = await api.get("/auth/me");
    if (!data.user) return null;
    const savedUser = getSavedUser();
    return { ...savedUser, ...data.user, username: savedUser?.username || data.user.username };
  } catch {
    return null;
  }
}
