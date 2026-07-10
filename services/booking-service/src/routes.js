const express = require("express");

const router = express.Router();

const manifest = {
  service: "booking-service",
  owns: ["Doctor", "DoctorSchedule", "Appointment", "AppointmentHistory"],
  plannedEndpoints: [
    "GET /doctors",
    "POST /doctors",
    "GET /doctors/:id",
    "PUT /doctors/:id",
    "DELETE /doctors/:id",
    "GET /doctor-schedules",
    "POST /doctor-schedules",
    "PUT /doctor-schedules/:id",
    "DELETE /doctor-schedules/:id",
    "GET /appointments",
    "GET /appointments/my",
    "POST /appointments",
    "PATCH /appointments/:id",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/doctorController.js",
    "angiagreen_backend/controllers/doctorScheduleController.js",
    "angiagreen_backend/controllers/appointmentController.js",
    "angiagreen_backend/routes/doctorRoutes.js",
    "angiagreen_backend/routes/doctorScheduleRoutes.js",
    "angiagreen_backend/routes/appointmentRoutes.js",
    "angiagreen_backend/models/Doctor.js",
    "angiagreen_backend/models/DoctorSchedule.js",
    "angiagreen_backend/models/Appointment.js",
    "angiagreen_backend/models/AppointmentHistory.js",
    "angiagreen_backend/validations/appointmentSchemas.js",
    "angiagreen_backend/validations/doctorScheduleSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
