
import { useState } from "react";
import { useUser } from "../context/UserContext";


function Profile() {

  const { user, updateUser } = useUser();

  const [formData, setFormData] = useState({
    name: user.name,
    email: user.email,
    phone: user.phone
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    updateUser(formData);

    alert("Profile updated successfully!");
  };

  const initials = user.name
    .split(" ")
    .map((word) => word[0])
    .join("")
    .toUpperCase();

  return (
    <div className="container py-5">
      <div className="row gy-4">

        <div className="col-md-4">
          <div className="card shadow-sm border-0 p-4">

            <div className="d-flex align-items-center mb-3">

              <div
                className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center"
                style={{ width: 64, height: 64 }}
              >
                <span className="fs-3">{initials}</span>
              </div>

              <div className="ms-3">
                <h4 className="mb-0">{user.name}</h4>
                <p className="text-muted mb-0">
                  Member since 2026
                </p>
              </div>

            </div>

            <p className="mb-2"><strong>Email</strong></p>
            <p className="text-muted">{user.email}</p>

            <p className="mb-2"><strong>Phone</strong></p>
            <p className="text-muted">{user.phone}</p>

            <p className="mb-2"><strong>Location</strong></p>
            <p className="text-muted">{user.location}</p>

          </div>
        </div>

        <div className="col-md-8">
          <div className="card shadow-sm border-0 p-4">

            <h1 className="h3 mb-3">Profile Settings</h1>

            <p className="text-muted">
              Update your personal information.
            </p>

            <form className="row g-3 mt-4" onSubmit={handleSubmit}>

              <div className="col-md-6">
                <label className="form-label">Full Name</label>
                <input
                  className="form-control"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="col-md-6">
                <label className="form-label">Email</label>
                <input
                  className="form-control"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="col-md-6">
                <label className="form-label">Phone</label>
                <input
                  className="form-control"
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                />
              </div>

              <div className="col-12">
                <button className="btn btn-primary" type="submit">
                  Save Profile
                </button>
              </div>

            </form>
          </div>
        </div>

      </div>
    </div>
  );
}

export default Profile;
