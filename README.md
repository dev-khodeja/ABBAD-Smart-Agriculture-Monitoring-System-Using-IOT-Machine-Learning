# ABBAD Smart Agriculture Monitoring System Using IOT & Machine Learning

ABAAD Smart Agri is a smart-farming project that combines a web dashboard, a Node.js API, machine-learning services, and an optional ESP32 camera and soil-moisture sensor.

## Features

- User registration and login
- Farm dashboard with weather, soil readings, alerts, and insect detection history
- Crop-leaf image analysis
- ESP32 sensor readings and camera image uploads
- Optional email notifications for alerts and password resets

## Project structure

```text
client/                 React and Vite frontend
server/                 Express API and MongoDB models
ml/                     Flask image-analysis service and model files
esp32/esp32_sender/     ESP32 camera and soil-sensor firmware
```

The ML service expects its model weights and class files in `ml/` and `ml/leaf/`. These files are part of the application setup; do not remove them unless you replace or configure the corresponding models.

## Requirements

- Node.js and npm
- Python and pip
- MongoDB (local or hosted)
- ESP32-S3 camera and a compatible soil-moisture sensor (optional)

## Setup

### 1. Configure the API

Create `server/.env` with the required database connection and a private JWT secret:

```env
MONGO_URI=mongodb://127.0.0.1:27017/abaad
JWT_SECRET=replace-with-a-long-random-secret
```

Optional server settings:

```env
PORT=5000
DEVICE_KEY=replace-with-a-private-device-key
CLIENT_URL=http://localhost:5173
ML_URL=http://127.0.0.1:8000
```

For email notifications and password-reset emails, also set `SMTP_USER` and `SMTP_PASS` in `server/.env`. Without SMTP credentials, the application can run, but it cannot send email.

Install dependencies and start the API:

```powershell
cd server
npm install
npm run dev
```

The API connects to MongoDB before it starts listening.

### 2. Configure and start the ML service

In a separate terminal:

```powershell
cd ml
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python server.py
```

By default, the ML service listens on `127.0.0.1:8000`. It loads the insect-detection weights and available leaf models from the `ml/` directory. You can override the insect model path or service port with `MODEL_PATH` and `ML_PORT`.

### 3. Start the frontend

In another terminal:

```powershell
cd client
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). Vite proxies `/api`, `/uploads`, and `/brand` requests to the API at `http://localhost:5000`.

To create a production frontend build, run `npm run build` from `client/`.

## ESP32 setup (optional)

Open `esp32/esp32_sender/esp32_sender.ino` in the Arduino IDE or another ESP32-compatible development environment. Configure the Wi-Fi network, the API server's reachable address, and the device key to match the server configuration before flashing the board. Do not commit real Wi-Fi credentials or device keys.

The firmware sends soil readings to `/api/iot/reading` and JPEG camera images to `/api/iot/image`. The server and ESP32 must be able to reach each other over the network.

## Notes

- The first account registered is assigned the administrator role.
- Uploaded runtime images in `server/uploads/`, environment files, dependencies, and build output are excluded by `.gitignore`.
- The ML model files can be large; ensure they are available locally before starting the ML service.
