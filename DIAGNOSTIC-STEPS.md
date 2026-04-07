# Run This Diagnostic

Your `.env` file is perfect and MongoDB is connected. Let's find out what's failing.

## 🔍 Run These Commands:

### 1. Check if shared package is built:

```bash
cd shared
npm run build
cd ..
```

### 2. Check if all dependencies are installed:

```bash
npm install
```

### 3. Start services individually to see which one fails:

**Terminal 1 - Gateway:**

```bash
cd gateway
npm run dev
```

Leave this running and open a new terminal...

**Terminal 2 - Auth Service:**

```bash
cd services\auth
npm run dev
```

Leave this running and open a new terminal...

**Terminal 3 - Core Service:**

```bash
cd services\core
npm run dev
```

Leave this running and open a new terminal...

**Terminal 4 - Chat Service:**

```bash
cd services\chat
npm run dev
```

Leave this running and open a new terminal...

**Terminal 5 - Client:**

```bash
cd client
npm run dev
```

## 🎯 Which Service Fails?

When you run them individually, one will show an error. **Tell me which one fails and what the error message is.**

---

## Common Issues & Quick Fixes:

### If Gateway fails:

- Check if ports 3000 is already in use
- Solution: Change GATEWAY_PORT in .env to 3001

### If Auth Service fails:

- Make sure shared package is built: `cd shared && npm run build && cd ..`

### If Core Service fails:

- Make sure shared package is built: `cd shared && npm run build && cd ..`

### If Chat Service fails:

- Missing dependencies: `cd services\chat && npm install redis jsonwebtoken @types/jsonwebtoken && cd ..\..`

### If Client fails:

- Missing dependencies: `cd client && npm install react-router-dom socket.io-client && cd ..`

---

## 📋 Pre-Flight Checklist:

Run these in order:

```bash
# 1. Build shared package
cd shared
npm run build
cd ..

# 2. Install client dependencies
cd client
npm install react-router-dom socket.io-client
cd ..

# 3. Install chat dependencies
cd services\chat
npm install redis jsonwebtoken @types/jsonwebtoken
cd ..\..

# 4. Now try starting everything
npm run dev
```

---

## 🆘 If Still Failing:

Share the **exact error message** from the terminal, including:

- Which service is failing
- The full error stack trace
- Any warnings before the error

I'll help you fix it!
