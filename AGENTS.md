# Adda Ludo - Project Context & Architecture

> **Last Updated:** July 2026
> **Status:** Backend Rewrite Phase
> **Scope:** 1v1 Challenge Game Played on External Ludo King App

---

## 1. Product Overview

Adda Ludo is a **simple CRUD web application** with real-money wagering. Users create 1v1 challenges, pay entry fees, play in the external **Ludo King mobile app**, and submit results for prize distribution.

**Critical Rule:** The game is NEVER played inside the website. The website is only for:
- Challenge creation and matchmaking
- Payment (entry fees, deposits, withdraws)
- Result submission (win/loss/cancel + screenshot)
- Admin approval/rejection

---

## 2. Technology Stack

### Frontend (User App)
- **Framework:** React 19
- **Bundler:** Vite
- **Styling:** Tailwind CSS v3.4.17
- **Routing:** React Router v6
- **HTTP:** Axios
- **Build Target:** Static SPA deployed to Vercel/Netlify

### Frontend (Admin Panel)
- **Framework:** React 19
- **Bundler:** Create React App (CRA) - will migrate to Vite eventually
- **Styling:** Custom CSS files
- **HTTP:** Axios with JWT interceptor
- **Build Target:** Static SPA deployed to Vercel

### Backend
- **Runtime:** Node.js (ES Modules)
- **Framework:** Express.js
- **Database:** MongoDB Atlas (M0 Sandbox - 500MB limit)
- **ODM:** Mongoose
- **Auth:** JWT (jsonwebtoken)
- **File Uploads:** Multer (for screenshots, QR codes)
- **SMS:** MSGBRIDGE HTTP API (fallback mode acceptable)
- **OTP:** In-memory JavaScript object (not Redis/MongoDB)
- **WebSocket:** Socket.io (minimal usage - only for battle list real-time updates)
- **Deployment:** Railway/Render/VPS with PM2

---

## 3. Database Schema (Final - 6 Collections)

### 3.1 `users`
Core user identity. Created on OTP verification.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `phone` | String | Yes | Unique, 10 digits |
| `name` | String | Yes | Default: "PlayerXXX" |
| `password` | String | Yes | Hashed, or "nopassword" for OTP-only |
| `role` | String | Yes | enum: ["user", "admin"] |
| `status` | String | Yes | enum: ["active", "blocked"] |
| `referralCode` | String | Yes | Unique, format: "BA-XXXXXX" |
| `referredBy` | ObjectId | No | Reference to User who referred |
| `kycStatus` | String | No | enum: ["pending", "approved", "rejected", ""] |
| `kyc` | Object | No | `{ frontImage, backImage, selfieImage }` |

### 3.2 `wallets`
One wallet per user. Never deleted.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| `userId` | ObjectId | Required | ref: "User", unique |
| `balance` | Number | 0 | Main deposit balance |
| `bonus` | Number | 0 | Admin-granted bonus |
| `winnings` | Number | 0 | Prize money from wins |
| `referralBalance` | Number | 0 | Referral commission earnings |
| `locked` | Number | 0 | Money held during pending contests |

**Deduction Priority for Entry Fees:** `bonus` → `balance` → `winnings`
**Refund Destination:** Always `balance` (never back to bonus/winnings)
**Winner Credit:** `winnings` only (NOT `balance`)
**Withdraw Source:** `winnings` only
**Referral Redeem:** `referralBalance` → `balance`

### 3.3 `transactions`
Universal financial ledger. Every money movement creates one document here.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `userId` | ObjectId | Yes | ref: "User" |
| `amount` | Number | Yes | min: 0 |
| `type` | String | Yes | See enum below |
| `status` | String | Yes | default: "success". enum: ["pending", "success", "failed", "rejected"] |
| `direction` | String | No | enum: ["in", "out", null]. Only for deposit/withdraw |
| `note` | String | No | Human readable description |
| `adminNote` | String | No | Admin internal note |
| `contestId` | String | No | Links to contest (was roomId) |
| `paymentMethod` | String | No | "qr" or "upi_bank". Only for deposits |
| `utr` | String | No | Unique transaction reference. Sparse unique index. Only for deposits |
| `screenshot` | String | No | Screenshot URL. Only for deposits |
| `withdrawMethod` | String | No | "bank", "upi", "qr". Only for withdraws |
| `details` | Object | No | Bank/UPI info. Only for withdraws |
| `approvedBy` | ObjectId | No | ref: "User" |
| `approvedAt` | Date | No | |
| `uniqueTransactionKey` | String | No | Sparse unique. Prevents double-processing |
| `balanceAfter` | Number | No | Wallet state snapshot after transaction |

**Type Enum:**
- `deposit` — Money coming in
- `withdraw` — Money going out
- `game_entry` — Contest entry fee locked
- `game_win` — Contest prize credited to winner
- `refund` — Entry fee returned (cancelled contest)
- `bonus` — Admin granted bonus
- `penalty` — Admin deducted penalty
- `referral_commission` — 2% of winner's bet to referrer
- `referral_redeem` — User converted referralBalance to balance
- `admin_adjust` — Manual admin balance correction

### 3.4 `contests`
The 1v1 challenge. Replaces `battles`, `matches`, `gameRooms`, `matchProofs`.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `contestId` | String | Yes | Unique, indexed. Format: "contest_" + timestamp + random |
| `entryFee` | Number | Yes | min: 50, max: 100000. Must be multiple of 50 |
| `prize` | Number | Yes | Calculated: (entryFee * 2) - commission |
| `commission` | Number | Yes | 5% of pool for 50-500, 2.5% for 500+ |
| `players` | Array | Yes | Always 2 objects. See Player Object below |
| `winner` | Object | No | `{ userId, username }` |
| `entryLocked` | Boolean | No | default: false. Money deducted from wallets |
| `resultSettled` | Boolean | No | default: false. Winner paid / refunded |
| `status` | String | Yes | default: "open". See Status Enum below |
| `ludoKingRoomCode` | String | No | 8-digit code from Ludo King app |
| `timerStartedAt` | Date | No | When contest timer began |
| `startedAt` | Date | No | When contest became "running" |
| `completedAt` | Date | No | When contest finished |
| `adminNote` | String | No | Admin internal note |
| `cancelledReason` | String | No | Why cancelled |
| `isDummy` | Boolean | No | default: false. Fake contests for social proof |
| `dummyName` | String | No | Display name for dummy |
| `dummyMobile` | String | No | Fake phone for dummy |

**Player Object (inside players array):**
```javascript
{
  userId: ObjectId (ref: "User"),
  username: String,
  amount: Number,          // entry fee paid by this player
  role: String,             // enum: ["creator", "opponent"]
  result: String,           // enum: ["win", "loss", "cancel", null]
  screenshotUrl: String,    // result proof image
  submittedAt: Date         // when result was submitted
}
```

**Status Enum (Lifecycle):**
1. `open` — Creator made contest, waiting for opponent
2. `join_requested` — Opponent clicked join, creator hasn't accepted yet
3. `running` — Creator accepted, both entry fees locked, timer started
4. `room_submitted` — Creator submitted Ludo King room code
5. `result_submitted` — One or both players submitted result
6. `cancel_requested` — One player submitted "cancel"
7. `approved` — Winner auto-settled or admin approved, money credited
8. `cancelled` — Refunded by admin or both cancelled

**Important:** `approved` and `cancelled` are terminal states. No further changes allowed.

**Auto-Cleanup:** Only terminal contests (`approved`, `cancelled`) older than 30 days can be archived. Active contests are NEVER auto-deleted.

### 3.5 `paymentsettings`
Platform's deposit receiving details. Always exactly 1 document.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| `scanner.image` | String | "" | QR code image path |
| `scanner.min` | Number | 0 | Min deposit for QR |
| `scanner.max` | Number | 2000 | Max deposit for QR |
| `scanner.active` | Boolean | true | Is QR active |
| `upiList` | [String] | [] | Array of UPI IDs |
| `upiLimit.min` | Number | 2000 | Min for UPI |
| `upiLimit.max` | Number | 100000 | Max for UPI |
| `bank.name` | String | "" | Bank name |
| `bank.accountNumber` | String | "" | Account number |
| `bank.ifsc` | String | "" | IFSC code |
| `bank.active` | Boolean | true | Is bank active |
| `active` | Boolean | true | Master toggle |

### 3.6 `trackedaccounts`
Admin fraud surveillance list. Stores phone numbers the admin team wants to monitor.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `phone` | String | Yes | Unique, 10 digits |
| `note` | String | No | Admin remark (e.g., "Suspicious user") |

**Usage:**
- Admin adds a phone number to track
- Admin can view a report showing wins/losses/net data for tracked users
- Does NOT block users or affect gameplay — purely monitoring

---

## 4. Backend Architecture (New)

### Folder Structure
```
backend/
  config/
    db.js              # MongoDB connection

  controllers/
    auth.controller.js      # User OTP, admin login
    user.controller.js      # Profile, referrals
    contest.controller.js   # Create, join, accept, room code, result, cancel, list
    transaction.controller.js # Deposit request, withdraw request, history
    admin.controller.js     # Approve/reject everything, dashboard, bonuses, penalties
    payment.controller.js   # Payment settings (already clean)

  services/
    wallet.service.js       # ALL wallet operations - single source of truth
    contest.service.js      # Prize calculation, settlement logic

  utils/
    apiResponse.js          # Standardized response format
    asyncHandler.js         # Catch async errors without try/catch
    generateId.js           # Unique ID generators (contestId, referralCode)

  middleware/
    auth.js                 # JWT verification
    adminAuth.js            # Admin role verification
    upload.js               # Multer configuration

  models/
    user.js
    wallet.js
    transaction.js
    contest.js
    paymentSetting.js
    trackedAccount.js

  routes/
    auth.routes.js
    user.routes.js
    contest.routes.js
    transaction.routes.js
    admin.routes.js
    payment.routes.js

  server.js
```

### Response Standard
Every single API response must follow this format:

**Success:**
```json
{
  "success": true,
  "message": "Optional human readable message",
  "data": { ... }
}
```

**Error:**
```json
{
  "success": false,
  "error": "Human readable error message",
  "code": "ERROR_CODE"
}
```

**Error Codes (examples):**
- `INSUFFICIENT_BALANCE`
- `CONTEST_NOT_FOUND`
- `ALREADY_JOINED`
- `CONTEST_FULL`
- `UNAUTHORIZED`
- `INVALID_AMOUNT`
- `RESULT_ALREADY_SUBMITTED`

### Async Handler Pattern
Never use try/catch in controllers. Use asyncHandler wrapper:
```javascript
const createContest = asyncHandler(async (req, res) => {
  // Just write logic. Throws are caught automatically.
});
```

---

## 5. API Endpoints

### Auth Routes (`/api/auth`)
- `POST /otp/send` — Send OTP to phone
- `POST /otp/verify` — Verify OTP, register/login user, create wallet, return JWT
- `POST /admin/login` — Admin login with credentials

### User Routes (`/api/user`)
- `GET /profile` — Get user profile + wallet
- `PATCH /profile` — Update name
- `GET /referrals` — Get referral info and earnings

### Contest Routes (`/api/contests`)
- `GET /open` — List open contests (public, no auth needed for list)
- `POST /create` — Create new contest
- `POST /join/:contestId` — Request to join a contest
- `POST /accept/:contestId` — Creator accepts join request
- `POST /room-code/:contestId` — Submit Ludo King room code
- `POST /result/:contestId` — Submit win/loss/cancel + screenshot
- `POST /cancel/:contestId` — Cancel contest (open or join_requested only)
- `GET /my-contests` — List user's contest history
- `GET /:contestId` — Get single contest details

### Transaction Routes (`/api/transactions`)
- `POST /deposit` — Create deposit request
- `GET /deposits` — Get user's deposit history
- `POST /withdraw` — Create withdraw request
- `GET /withdraws` — Get user's withdraw history
- `GET /history` — Get all transaction history

### Admin Routes (`/api/admin`)
- `GET /dashboard` — Dashboard stats (users, deposits, withdraws, contests, etc.)
- `GET /contests` — List all contests with filters
- `GET /contests/:id` — Single contest detail
- `PATCH /contests/:id/approve` — Approve winner (with winnerId)
- `PATCH /contests/:id/reject` — Reject/cancel contest + refund
- `GET /transactions` — All transactions with filters
- `GET /deposits` — Pending deposits list
- `PATCH /deposits/:id/approve` — Approve deposit
- `PATCH /deposits/:id/reject` — Reject deposit
- `GET /withdraws` — Pending withdraws list
- `PATCH /withdraws/:id/approve` — Approve withdraw
- `PATCH /withdraws/:id/reject` — Reject withdraw (refund to winnings)
- `GET /users` — User list with search
- `PATCH /users/:id/block` — Block/unblock user
- `POST /bonus` — Add bonus to user
- `POST /penalty` — Deduct penalty from user
- `POST /dummy-contests` — Create dummy contest
- `DELETE /dummy-contests/:id` — Delete dummy contest
- `GET /kyc` — KYC pending list
- `PATCH /kyc/:id/approve` — Approve KYC
- `PATCH /kyc/:id/reject` — Reject KYC

### Payment Routes (`/api/payment`)
- `GET /settings` — Public: get payment settings (QR, UPI, bank)
- `POST /upload-scanner` — Admin: upload QR image
- `POST /save-upi` — Admin: save UPI list
- `POST /save-bank` — Admin: save bank details

---

## 6. Business Logic Rules

### Contest Lifecycle Rules
1. **Creation:** Any authenticated user can create. Must have sufficient balance.
2. **Join:** Any authenticated user except creator can request join. Creator must accept.
3. **Accept:** Creator accepts → both entry fees locked → status becomes "running".
4. **Room Code:** Only creator can submit. Must be exactly 8 digits.
5. **Result Submission:** Both players must submit. Each can only submit once.
6. **Auto-Settlement:** If one says "win" and other says "loss" → winner gets prize immediately. No admin needed.
7. **Conflict:** If both say "win", both say "loss", or one says "cancel" → goes to admin.
8. **Cancel:** 
   - Open contest: Only creator can cancel. No money deducted yet.
   - Join requested: Creator can cancel. Opponent can cancel their request (goes back to open).
   - Running: Cannot cancel. Must use "cancel" result submission.
9. **Refund:** On cancel, both players get entry fee back to `balance`. Refund is always to `balance`.

### Financial Rules
1. **Entry Fee Lock Priority:** `bonus` → `balance` → `winnings`
2. **Winner Prize Credit:** Goes to `winnings` only. Then user can withdraw from `winnings`.
3. **Refund:** Always goes to `balance`. Never to `bonus` or `winnings`.
4. **Withdraw Source:** Only from `winnings`. User cannot withdraw `balance` or `bonus`.
5. **Referral Commission:** 2% of winner's bet amount. Credited to referrer's `referralBalance`.
6. **Referral Redeem:** User can convert `referralBalance` to `balance`.
7. **Deposit:** Adds to `balance`.
8. **Bonus:** Adds to `bonus`.
9. **Penalty:** Deducts from `bonus` → `balance` → `winnings` (in that order).

### Prize Calculation
- **50 - 500:** 5% platform fee per player (10% total). Prize = (entryFee * 2) - (entryFee * 0.10)
- **501 - 100,000:** 2.5% platform fee per player (5% total). Prize = (entryFee * 2) - (entryFee * 0.05)

---

## 7. Migration Plan (Production)

### Phase 1: Local Development
- Write all new backend code in `/backend-v2/` or directly overwrite existing files
- Test locally with `npm run dev`

### Phase 2: Local Migration Testing
1. Take `mongodump` of production database
2. Restore locally
3. Run migration script to convert old data to new schema:
   - `battles` + `matches` → `contests`
   - `deposits` + `withdraws` + old `transactions` → new `transactions`
4. Run validation scripts (count check, sum check, spot check)
5. Run financial audit script
6. Fix any issues found

### Phase 3: Pre-Maintenance
1. Announce maintenance window (12 hours notice)
2. Soft block: Stop allowing new contest creation 3-4 hours before
3. Let running contests finish naturally

### Phase 4: Maintenance Window (~1-2 hours)
1. Push maintenance mode (frontend shows "under maintenance")
2. Wait 5 minutes for active users to disconnect
3. Take fresh `mongodump` of production
4. Run migration script on fresh dump
5. Validate migrated data
6. Rename old collections to `_archive_YYYYMMDD` (never delete)
7. Deploy new backend code
8. Deploy updated frontend code (if API changes require it)
9. Team testing with pre-selected accounts
10. Remove maintenance mode
11. Monitor aggressively for 2 hours

### Phase 5: Rollback Plan
If critical bug found within first 30 minutes:
1. Enable maintenance mode
2. Re-deploy old backend code
3. Rename archive collections back to original names
4. Remove maintenance mode
5. Debug locally, fix, schedule next maintenance

---

## 8. Dead Code to Delete

### Backend
- `models/gameRoom.js`
- `models/battle.js`
- `models/match.js`
- `models/matchProof.js`
- `models/otp.js` (OTP is in-memory in server.js)
- `controllers/gameController.js`
- `controllers/battleController.js`
- `controllers/matchController.js`
- `controllers/matchProofController.js`
- `controllers/adminController.js` (old version)
- `controllers/adminBattleController.js`
- `socket/gameSocket.js`
- `routes/gameRoutes.js`
- `routes/battleRoutes.js` (old version)
- `routes/match.js` (old version)
- `routes/matchProofRoutes.js`
- `routes/admin.js` (old version, will be replaced)

### Frontend (User App)
- `components/board.jsx`
- `components/dice.jsx`
- `pages/Lobby.jsx`
- `pages/Game.jsx`
- `socket.js` (if only used by dead pages)

### Frontend (Admin Panel)
Keep all admin panel code. Only update API URLs and data field mappings.

---

## 9. Frontend-Backend Contract

The admin panel already expects certain API shapes. The new backend must return data in these shapes (or we update the admin panel):

### Contest List (Matches.jsx expects)
```javascript
{
  _id,
  contestId,        // was battleId
  entryFee,         // was amount
  prize,
  status,
  createdAt,
  players: [
    { userId, username, amount, role, result, screenshotUrl, submittedAt }
  ],
  winner: { userId, username },
  ludoKingRoomCode,
  adminNote,
  results: [        // Keep this shape for backward compat
    { user, result, screenshot, submittedAt }
  ]
}
```

### Dashboard Stats (Dashboard.jsx expects)
```javascript
{
  totalUsers,
  newUsers,
  totalDeposit,
  totalWithdraw,
  totalEarnings,
  totalCommission,
  totalReferral,
  totalBonus,
  totalPenalty,
  holdBalance,
  walletBalance,
  todayDeposit,
  todayWithdraw,
  todayCommission,
  todayBonus,
  todayPenalty,
  // sparkline arrays
  users: [count, count, ...],
  deposit: [amount, amount, ...],
  withdraw: [amount, amount, ...],
  commission: [amount, amount, ...]
}
```

---

## 10. Security Rules

1. **Never trust client data.** Always validate on server.
2. **Financial operations must be atomic.** Use `findOneAndUpdate` with conditions.
3. **Idempotency is required.** Every financial operation uses `uniqueTransactionKey`.
4. **Duplicate payout prevention.** `game_win` transactions have partial unique index on `{ contestId, type, status }`.
5. **Admin endpoints require both auth AND admin role.**
6. **File uploads restricted to images only.** Validate MIME type and size.
7. **CORS properly configured.** Only allow known origins.
8. **Rate limiting on OTP endpoints.** Prevent SMS abuse.
9. **Sensitive data never logged.** No wallet balances or UTR numbers in console logs.
10. **Maintenance mode can be toggled via env variable.** `MAINTENANCE_MODE=true`

---

## 11. Development Workflow

### How We Work
1. One file at a time
2. Backend first, then frontend updates
3. Each file is reviewed before moving to next
4. Local testing after every 2-3 files
5. No production deployment until all files are written and tested locally

### File Writing Order
1. `utils/asyncHandler.js`
2. `utils/apiResponse.js`
3. `utils/generateId.js`
4. `config/db.js`
5. `services/wallet.service.js`
6. `services/contest.service.js`
7. `controllers/auth.controller.js`
8. `controllers/user.controller.js`
9. `controllers/contest.controller.js`
10. `controllers/transaction.controller.js`
11. `controllers/admin.controller.js`
12. `controllers/payment.controller.js`
13. All route files
14. `server.js`
15. Migration scripts
16. Validation scripts

---

## 12. Known Issues to Fix

1. `gameSocket.js` double-credits winner (adds to both winnings AND balance)
2. `matchController.js` uses invalid transaction types "debit" and "credit" not in enum
3. `withdraw.js` has "penalty" as a method (semantically wrong)
4. `admin.js` inconsistent totalBalance calculation
5. `walletcontroller.js` `deductMoney` check is broken (checks only `balance` but deducts from `balance + bonus + winnings`)
6. Multiple wallet auto-creation logic scattered across 8+ files
7. `gameRoutes.js` uses `require()` in ES module project
8. Mixed API response formats across controllers

---

## 13. Notes

- **Database size:** ~100MB (870 users, 6201 transactions). Migration should complete in under 10 minutes.
- **Production collection counts (July 2026):**
  - `users`: 870
  - `wallets`: 871
  - `transactions`: 6201
  - `battles`: 100 (main active collection)
  - `deposits`: 431
  - `withdraws`: 365
  - `trackedaccounts`: 13
  - `paymentsettings`: 1
  - `matches`: 3 (essentially dead, minimal migration needed)
  - `matchproofs`: 0 (empty, skip in migration)
- **MongoDB Atlas tier:** M0 (500MB). Monitor storage during migration.
- **File uploads path:** `/backend/uploads/` served via `express.static`.
- **Environment variables required:** `JWT_SECRET`, `MONGO_URI`, `PORT`, `CLIENT_URL`, `ADMIN_URL`.
- **OTP expires:** 5 minutes (in-memory).
- **Master OTP bypass:** 999999 (for testing only, consider removing in production).
- **Image hosting:** Self-hosted via multer uploads. No CDN.
- **Penalty handling:** Deducted from user wallet (bonus → balance → winnings priority). Not tracked as platform income.

---

## 14. Decisions Log (Answered)

| Question | Decision |
|----------|----------|
| Does admin use Tracked Accounts? | **YES** — 13 tracked accounts exist in production. Keep schema. |
| Keep KYC feature? | **YES** — Required for withdrawals. Keep in `user.js` schema. |
| Need agent/affiliate dashboard? | **NO** — Not discussed further. If needed later, build separately. |
| Where does penalty money go? | **Disappears from user** — Deducted from user wallet. Not tracked as platform income. |
| Contest chat/messaging? | **NO** — No chat between players. Simple product. |

## 15. Open Questions (If Any Arise)

- None currently. All core decisions are locked.

---

*This document is the single source of truth. Any deviation must be discussed and documented here.*
