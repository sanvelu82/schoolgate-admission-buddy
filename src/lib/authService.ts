// Simple authentication service with hardcoded credentials
const VALID_CREDENTIALS = {
  usernames: ["33050409003", "svvhitech2014@gmail.com"],
  password: "SvvHitech2014@",
};

export const authService = {
  login: async (username: string, password: string) => {
    // Simulate API call delay
    await new Promise((resolve) => setTimeout(resolve, 500));

    const isValidUsername = VALID_CREDENTIALS.usernames.some(
      (cred) => cred.toLowerCase() === username.toLowerCase()
    );

    if (!isValidUsername) {
      throw new Error("Invalid username or email");
    }

    if (password !== VALID_CREDENTIALS.password) {
      throw new Error("Invalid password");
    }

    // Return mock user object
    const token = btoa(`${username}:${password}:${Date.now()}`);
    localStorage.setItem("authToken", token);
    localStorage.setItem("authUser", username);

    return {
      email: username,
      displayName: "School Admin",
      token,
    };
  },

  logout: () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("authUser");
  },

  isAuthenticated: () => {
    return !!localStorage.getItem("authToken");
  },

  getUser: () => {
    const token = localStorage.getItem("authToken");
    const username = localStorage.getItem("authUser");

    if (!token || !username) {
      return null;
    }

    return {
      email: username,
      displayName: "School Admin",
    };
  },
};
