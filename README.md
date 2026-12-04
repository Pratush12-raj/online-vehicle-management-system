# Online Vehicle Management System

A full-stack **Online Vehicle Management System** built with **Node.js**, **SQLite (`node:sqlite`)**, **HTML**, **CSS**, and **JavaScript**.
Live Demo: https://pratush12-raj.github.io/online-vehicle-management-system/
## Features

- **User Registration & Authentication**: Secure registration, login, and role-based access (`user` / `admin`) using `scrypt` password hashing and `HttpOnly` signed session cookies.
- **Vehicle Management**: Add, view, update, and delete vehicle records (registration number, type, brand, model, manufacturing year).
- **Driver Management**: Manage driver details, contact numbers, driving licence numbers, expiry dates, and vehicle assignments.
- **Document Management**: Upload, preview/download, and delete Registration Certificates, Driving Licences, Pollution Certificates, and Insurance Documents.
- **Insurance Management**: Track policy numbers, insurers, coverage dates, premiums, and expiry status (`Active`, `Expiring Soon`, `Expired`).
- **Maintenance Management**: Log service dates, service types, costs, notes, and next service dates.
- **Fuel Expense Management**: Record fuel quantity and cost with total spend summaries.
- **Reminders & Notifications**: Automatic alerts for expired and upcoming (within 30 days) insurance, documents, driver licences, and scheduled servicing.
- **Vehicle Showroom, Booking & Delivery**: Search available inventory, select a vehicle, create a booking, complete payment via the integrated Payment Gateway, and track delivery status.
- **Admin Dashboard**: Manage registered users, monitor vehicle records, manage sales inventory, and update order delivery statuses.

## Run Locally

Requires **Node.js 22.5+** (tested on **Node.js v24**). No external `npm` packages required.

```bash
npm start
```

Open **http://localhost:3000** in your browser.

### Demo Credentials
- **User**: `pratush` / `user123`
- **Admin**: `admin` / `admin123`

## Deployment

Because this application includes a **Node.js backend** and **SQLite database**, deploy it on a Node.js host such as **Render**, **Railway**, or **Fly.io** (GitHub Pages only serves static HTML/CSS/JS without a backend):

1. Push this repository to GitHub (`https://github.com/Pratush12-raj/online-vehicle-management-system`).
2. Connect the GitHub repository to [Render](https://render.com) or [Railway](https://railway.app) as a **Web Service**:
   - **Build Command**: *(leave empty or `npm install`)*
   - **Start Command**: `node server.js`
   - **Node Version**: `24` (or `22.12+`)
