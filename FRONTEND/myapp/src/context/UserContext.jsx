import React, { createContext, useContext, useEffect, useState } from "react";

const UserContext = createContext();

export function UserProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null") || {
        name: "",
        email: "",
        phone: "",
        location: ""
      };
    } catch {
      return { name: "", email: "", phone: "", location: "" };
    }
  });

  useEffect(() => {
    const syncUser = () => {
      try {
        setUser(JSON.parse(localStorage.getItem("user") || "null") || {
          name: "",
          email: "",
          phone: "",
          location: ""
        });
      } catch {
        setUser({ name: "", email: "", phone: "", location: "" });
      }
    };
    window.addEventListener("storage", syncUser);
    window.addEventListener("finance-auth-change", syncUser);
    return () => {
      window.removeEventListener("storage", syncUser);
      window.removeEventListener("finance-auth-change", syncUser);
    };
  }, []);

  const updateUser = (updatedData) => {
    setUser((prevUser) => ({
      ...prevUser,
      ...updatedData
    }));
    try {
      const nextUser = { ...user, ...updatedData };
      localStorage.setItem("user", JSON.stringify(nextUser));
    } catch {
      // local state still updates if browser storage is unavailable
    }
  };

  return (
    <UserContext.Provider value={{ user, updateUser }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  return useContext(UserContext);
}