import type { AuthService } from "./contracts";
import { APIError } from "./errors";
import { demoUser } from "./mocks/seed";
import { getState, latency, writeState } from "./mocks/state";
export const authService: AuthService = {
  async getUser() {
    await latency();
    return getState().user;
  },
  async login({ email, password, role }) {
    await latency();
    if (
      !email.includes("@") ||
      password.length < 8 ||
      !["CUSTOMER", "ORGANIZER", "ADMIN"].includes(role)
    )
      throw new APIError(
        "INVALID_REQUEST",
        "Enter a valid email and a password of at least 8 characters.",
      );
    const s = getState();
    s.user = {
      id:
        role === "CUSTOMER"
          ? demoUser.id
          : role === "ORGANIZER"
            ? "organizer-demo"
            : "admin-demo",
      name:
        role === "CUSTOMER"
          ? demoUser.name
          : role === "ORGANIZER"
            ? "Morgan Lee"
            : "Sam Chen",
      email,
      role,
    };
    writeState(s);
    return s.user;
  },
  async register({ name, email, password }) {
    await latency();
    if (!name.trim() || !email.includes("@") || password.length < 8)
      throw new APIError("INVALID_REQUEST", "Check your registration details.");
    const s = getState();
    s.user = { ...demoUser, name, email };
    writeState(s);
    return s.user;
  },
  async logout() {
    await latency();
    const s = getState();
    s.user = null;
    writeState(s);
  },
  async updateProfile({ name }) {
    await latency();
    const s = getState();
    if (!s.user || !name.trim())
      throw new APIError("INVALID_REQUEST", "Sign in and enter your name.");
    s.user.name = name.trim();
    writeState(s);
    return s.user;
  },
  async recoverPassword(email) {
    await latency();
    if (!email.includes("@"))
      throw new APIError("INVALID_REQUEST", "Enter a valid email address.");
  },
};
