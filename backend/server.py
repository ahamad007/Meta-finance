from fastapi import FastAPI, APIRouter, HTTPException, BackgroundTasks
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timedelta
import hashlib
import secrets
import resend

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Resend API Key (Get free key from resend.com)
RESEND_API_KEY = os.environ.get('RESEND_API_KEY', '')
if RESEND_API_KEY:
    resend.api_key = RESEND_API_KEY

# Create the main app
app = FastAPI()

# Create router with /api prefix
api_router = APIRouter(prefix="/api")

# Constants
LTG_RATE = 1000  # 1 USDT = 1000 LTG
MASTER_WALLET = "0xad71fbab7325E13EF1E0Fa5e264f0F6b3ce2EB53"  # BEP20/BSC Only
DAILY_STAKE_REWARD = 0.01  # 1% daily reward
REFERRAL_BONUS = 1000  # 1000 LTG for both referrer and referee
SPIN_REWARDS = [10, 25, 50, 100, 200, 500, 1000, 0, 5, 15]  # Spin wheel rewards
STAKE_LOCK_DAYS = 365  # 365 day lock period
MIN_WITHDRAWAL = 5  # Minimum 5 USDT withdrawal 

# ===================== MODELS =====================

class User(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    phone: str
    pin_hash: str
    name: str
    wallet_address: str = Field(default_factory=lambda: f"LTG-{secrets.token_hex(8).upper()}")
    referral_code: str = Field(default_factory=lambda: secrets.token_hex(4).upper())
    referred_by: Optional[str] = None
    usdt_balance: float = 0.0
    ltg_balance: float = 0.0
    total_referrals: int = 0
    last_spin_date: Optional[str] = None
    total_spin_earnings: float = 0.0
    email: Optional[str] = None
    email_verified: bool = False
    country: str = ""
    created_at: datetime = Field(default_factory=datetime.utcnow)

class UserCreate(BaseModel):
    phone: str
    pin: str
    name: str
    email: str
    country: str
    referral_code: Optional[str] = None

class UserLogin(BaseModel):
    phone: str
    pin: str

class UserResponse(BaseModel):
    id: str
    phone: str
    name: str
    email: str
    country: str
    email_verified: bool
    wallet_address: str
    referral_code: str
    usdt_balance: float
    ltg_balance: float
    total_referrals: int = 0
    last_spin_date: Optional[str] = None
    total_spin_earnings: float = 0.0

class EmailOTPRequest(BaseModel):
    email: str

class VerifyOTPRequest(BaseModel):
    email: str
    otp: str

class Transaction(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    type: str  # deposit, withdrawal, buy, sell, send, receive
    amount: float
    currency: str  # USDT or LTG
    status: str = "pending"  # pending, approved, rejected
    from_address: Optional[str] = None
    to_address: Optional[str] = None
    tx_hash: Optional[str] = None
    note: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class DepositRequest(BaseModel):
    user_id: str
    amount: float
    tx_hash: str  # User provides tx hash of their deposit
    currency: str = "USDT"  # USDT or BNB

class WithdrawRequest(BaseModel):
    user_id: str
    amount: float
    to_address: str  # User's external wallet address

class BuySellRequest(BaseModel):
    user_id: str
    amount: float  # Amount of LTG to buy/sell

class SendLTGRequest(BaseModel):
    from_user_id: str
    to_wallet_address: str
    amount: float

class AdminApproveRequest(BaseModel):
    transaction_id: str
    action: str  # approve or reject

# ===================== STAKING MODELS =====================

class Stake(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    amount: float
    daily_reward_rate: float = DAILY_STAKE_REWARD
    total_earned: float = 0.0
    last_reward_at: datetime = Field(default_factory=datetime.utcnow)
    status: str = "active"  # active, unstaked
    created_at: datetime = Field(default_factory=datetime.utcnow)
    unstaked_at: Optional[datetime] = None

class StakeRequest(BaseModel):
    user_id: str
    amount: float

class UnstakeRequest(BaseModel):
    user_id: str
    stake_id: str

class ClaimRewardRequest(BaseModel):
    user_id: str
    stake_id: str

class SpinRequest(BaseModel):
    user_id: str

# ===================== HELPER FUNCTIONS =====================

def hash_pin(pin: str) -> str:
    return hashlib.sha256(pin.encode()).hexdigest()

def generate_otp() -> str:
    """Generate a 6-digit OTP"""
    return str(secrets.randbelow(1000000)).zfill(6)

async def send_otp_email(email: str, otp: str):
    """Send OTP email through Resend"""
    if not RESEND_API_KEY:
        # Demo mode - just log the OTP
        print(f"[DEMO MODE] OTP for {email}: {otp}")
        return {"id": "demo"}
    
    try:
        response = resend.Emails.send({
            "from": "LTG Wallet <noreply@ltgwallet.com>",
            "to": email,
            "subject": "Your LTG Wallet Verification Code",
            "html": f"""
            <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px;">
                <h2 style="color: #FFD700; text-align: center;">LTG Lite Gold Token</h2>
                <p style="text-align: center;">Your verification code is:</p>
                <h1 style="text-align: center; font-size: 36px; letter-spacing: 8px; color: #333; background: #f5f5f5; padding: 20px; border-radius: 10px;">{otp}</h1>
                <p style="text-align: center; color: #666;">This code expires in 5 minutes.</p>
                <p style="text-align: center; color: #999; font-size: 12px;">If you didn't request this code, please ignore this email.</p>
            </div>
            """,
        })
        return response
    except Exception as e:
        print(f"Error sending email: {e}")
        # Fallback to demo mode
        print(f"[FALLBACK] OTP for {email}: {otp}")
        return {"id": "fallback"}

import random

# ===================== OTP ROUTES =====================

@api_router.post("/send-otp")
async def send_otp(req: EmailOTPRequest, background_tasks: BackgroundTasks):
    """Send OTP to email for verification"""
    email = req.email.lower().strip()
    
    # Check if email already registered
    existing = await db.users.find_one({"email": email, "email_verified": True})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # Generate OTP
    otp = generate_otp()
    
    # Store OTP in database
    otp_record = {
        "email": email,
        "otp": otp,
        "created_at": datetime.utcnow(),
        "expires_at": datetime.utcnow() + timedelta(minutes=5)
    }
    
    # Delete any existing OTP for this email
    await db.otps.delete_many({"email": email})
    await db.otps.insert_one(otp_record)
    
    # Send email in background
    background_tasks.add_task(send_otp_email, email, otp)
    
    return {"success": True, "message": "OTP sent to your email"}

@api_router.post("/verify-otp")
async def verify_otp(req: VerifyOTPRequest):
    """Verify OTP code"""
    email = req.email.lower().strip()
    
    # Find valid OTP
    otp_record = await db.otps.find_one({
        "email": email,
        "otp": req.otp,
        "expires_at": {"$gt": datetime.utcnow()}
    })
    
    if not otp_record:
        raise HTTPException(status_code=400, detail="Invalid or expired OTP")
    
    # Delete used OTP
    await db.otps.delete_one({"_id": otp_record["_id"]})
    
    return {"success": True, "message": "Email verified successfully", "email": email}

# ===================== AUTH ROUTES =====================

@api_router.post("/register", response_model=UserResponse)
async def register(user_data: UserCreate):
    # Check if phone already exists
    existing = await db.users.find_one({"phone": user_data.phone})
    if existing:
        raise HTTPException(status_code=400, detail="Phone number already registered")
    
    # Check if email already exists
    existing_email = await db.users.find_one({"email": user_data.email.lower()})
    if existing_email:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    referred_by = None
    # Handle referral code
    if user_data.referral_code:
        referrer = await db.users.find_one({"referral_code": user_data.referral_code})
        if referrer:
            referred_by = referrer["id"]
    
    user = User(
        phone=user_data.phone,
        pin_hash=hash_pin(user_data.pin),
        name=user_data.name,
        email=user_data.email.lower(),
        email_verified=True,  # Already verified via OTP
        country=user_data.country,
        referred_by=referred_by
    )
    
    # If referred, give bonus to both
    if referred_by:
        user.ltg_balance = REFERRAL_BONUS  # 1000 LTG to new user
        # Give bonus to referrer
        await db.users.update_one(
            {"id": referred_by},
            {
                "$inc": {"ltg_balance": REFERRAL_BONUS, "total_referrals": 1}
            }
        )
        # Create referral transaction for referrer
        ref_tx = Transaction(
            user_id=referred_by,
            type="referral_bonus",
            amount=REFERRAL_BONUS,
            currency="LTG",
            status="approved",
            note=f"Referral bonus for inviting {user_data.name}"
        )
        await db.transactions.insert_one(ref_tx.dict())
    
    await db.users.insert_one(user.dict())
    
    # Create signup bonus transaction if referred
    if referred_by:
        signup_tx = Transaction(
            user_id=user.id,
            type="signup_bonus",
            amount=REFERRAL_BONUS,
            currency="LTG",
            status="approved",
            note="Signup bonus via referral"
        )
        await db.transactions.insert_one(signup_tx.dict())
    
    return UserResponse(
        id=user.id,
        phone=user.phone,
        name=user.name,
        email=user.email,
        country=user.country,
        email_verified=user.email_verified,
        wallet_address=user.wallet_address,
        referral_code=user.referral_code,
        usdt_balance=user.usdt_balance,
        ltg_balance=user.ltg_balance,
        total_referrals=user.total_referrals,
        last_spin_date=user.last_spin_date,
        total_spin_earnings=user.total_spin_earnings
    )

@api_router.post("/login", response_model=UserResponse)
async def login(login_data: UserLogin):
    user = await db.users.find_one({"phone": login_data.phone})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if user["pin_hash"] != hash_pin(login_data.pin):
        raise HTTPException(status_code=401, detail="Invalid PIN")
    
    return UserResponse(
        id=user["id"],
        phone=user["phone"],
        name=user["name"],
        email=user.get("email", ""),
        country=user.get("country", ""),
        email_verified=user.get("email_verified", False),
        wallet_address=user["wallet_address"],
        referral_code=user.get("referral_code", ""),
        usdt_balance=user["usdt_balance"],
        ltg_balance=user["ltg_balance"],
        total_referrals=user.get("total_referrals", 0),
        last_spin_date=user.get("last_spin_date"),
        total_spin_earnings=user.get("total_spin_earnings", 0)
    )

@api_router.get("/user/{user_id}", response_model=UserResponse)
async def get_user(user_id: str):
    user = await db.users.find_one({"id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    return UserResponse(
        id=user["id"],
        phone=user["phone"],
        name=user["name"],
        email=user.get("email", ""),
        country=user.get("country", ""),
        email_verified=user.get("email_verified", False),
        wallet_address=user["wallet_address"],
        referral_code=user.get("referral_code", ""),
        usdt_balance=user["usdt_balance"],
        ltg_balance=user["ltg_balance"],
        total_referrals=user.get("total_referrals", 0),
        last_spin_date=user.get("last_spin_date"),
        total_spin_earnings=user.get("total_spin_earnings", 0)
    )

# ===================== DEPOSIT ROUTES =====================

@api_router.get("/master-wallet")
async def get_master_wallet():
    return {"master_wallet": MASTER_WALLET}

@api_router.post("/deposit")
async def create_deposit(req: DepositRequest):
    user = await db.users.find_one({"id": req.user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    currency = req.currency.upper() if req.currency else "USDT"
    if currency not in ["USDT", "BNB"]:
        raise HTTPException(status_code=400, detail="Invalid currency. Use USDT or BNB")
    
    transaction = Transaction(
        user_id=req.user_id,
        type="deposit",
        amount=req.amount,
        currency=currency,
        status="pending",
        from_address="External",
        to_address=MASTER_WALLET,
        tx_hash=req.tx_hash,
        note=f"Deposit request of {req.amount} {currency} (BEP20/BSC)"
    )
    await db.transactions.insert_one(transaction.dict())
    
    return {"message": "Deposit request submitted", "transaction_id": transaction.id}

# ===================== WITHDRAWAL ROUTES =====================

@api_router.post("/withdraw")
async def create_withdrawal(req: WithdrawRequest):
    user = await db.users.find_one({"id": req.user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if req.amount < MIN_WITHDRAWAL:
        raise HTTPException(status_code=400, detail=f"Minimum withdrawal is {MIN_WITHDRAWAL} USDT")
    
    if user["usdt_balance"] < req.amount:
        raise HTTPException(status_code=400, detail="Insufficient USDT balance")
    
    # Deduct balance immediately (pending withdrawal)
    await db.users.update_one(
        {"id": req.user_id},
        {"$inc": {"usdt_balance": -req.amount}}
    )
    
    transaction = Transaction(
        user_id=req.user_id,
        type="withdrawal",
        amount=req.amount,
        currency="USDT",
        status="pending",
        from_address=MASTER_WALLET,
        to_address=req.to_address,
        note=f"Withdrawal request of {req.amount} USDT to {req.to_address}"
    )
    await db.transactions.insert_one(transaction.dict())
    
    return {"message": "Withdrawal request submitted", "transaction_id": transaction.id}

# ===================== BUY/SELL LTG ROUTES =====================

@api_router.post("/buy-ltg")
async def buy_ltg(req: BuySellRequest):
    user = await db.users.find_one({"id": req.user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    usdt_needed = req.amount / LTG_RATE  # 1000 LTG = 1 USDT
    
    if user["usdt_balance"] < usdt_needed:
        raise HTTPException(status_code=400, detail=f"Insufficient USDT. Need {usdt_needed} USDT")
    
    # Update balances
    await db.users.update_one(
        {"id": req.user_id},
        {
            "$inc": {
                "usdt_balance": -usdt_needed,
                "ltg_balance": req.amount
            }
        }
    )
    
    transaction = Transaction(
        user_id=req.user_id,
        type="buy",
        amount=req.amount,
        currency="LTG",
        status="approved",
        note=f"Bought {req.amount} LTG for {usdt_needed} USDT"
    )
    await db.transactions.insert_one(transaction.dict())
    
    return {"message": f"Successfully bought {req.amount} LTG", "usdt_spent": usdt_needed}

@api_router.post("/sell-ltg")
async def sell_ltg(req: BuySellRequest):
    user = await db.users.find_one({"id": req.user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if user["ltg_balance"] < req.amount:
        raise HTTPException(status_code=400, detail="Insufficient LTG balance")
    
    usdt_received = req.amount / LTG_RATE  # 1000 LTG = 1 USDT
    
    # Update balances
    await db.users.update_one(
        {"id": req.user_id},
        {
            "$inc": {
                "ltg_balance": -req.amount,
                "usdt_balance": usdt_received
            }
        }
    )
    
    transaction = Transaction(
        user_id=req.user_id,
        type="sell",
        amount=req.amount,
        currency="LTG",
        status="approved",
        note=f"Sold {req.amount} LTG for {usdt_received} USDT"
    )
    await db.transactions.insert_one(transaction.dict())
    
    return {"message": f"Successfully sold {req.amount} LTG", "usdt_received": usdt_received}

# ===================== SEND/RECEIVE LTG ROUTES =====================

@api_router.post("/send-ltg")
async def send_ltg(req: SendLTGRequest):
    sender = await db.users.find_one({"id": req.from_user_id})
    if not sender:
        raise HTTPException(status_code=404, detail="Sender not found")
    
    if sender["ltg_balance"] < req.amount:
        raise HTTPException(status_code=400, detail="Insufficient LTG balance")
    
    receiver = await db.users.find_one({"wallet_address": req.to_wallet_address})
    if not receiver:
        raise HTTPException(status_code=404, detail="Receiver wallet not found")
    
    if sender["id"] == receiver["id"]:
        raise HTTPException(status_code=400, detail="Cannot send to yourself")
    
    # Deduct from sender
    await db.users.update_one(
        {"id": req.from_user_id},
        {"$inc": {"ltg_balance": -req.amount}}
    )
    
    # Add to receiver
    await db.users.update_one(
        {"wallet_address": req.to_wallet_address},
        {"$inc": {"ltg_balance": req.amount}}
    )
    
    # Create send transaction
    send_tx = Transaction(
        user_id=req.from_user_id,
        type="send",
        amount=req.amount,
        currency="LTG",
        status="approved",
        from_address=sender["wallet_address"],
        to_address=req.to_wallet_address,
        note=f"Sent {req.amount} LTG to {req.to_wallet_address}"
    )
    await db.transactions.insert_one(send_tx.dict())
    
    # Create receive transaction
    receive_tx = Transaction(
        user_id=receiver["id"],
        type="receive",
        amount=req.amount,
        currency="LTG",
        status="approved",
        from_address=sender["wallet_address"],
        to_address=req.to_wallet_address,
        note=f"Received {req.amount} LTG from {sender['wallet_address']}"
    )
    await db.transactions.insert_one(receive_tx.dict())
    
    return {"message": f"Successfully sent {req.amount} LTG", "receiver_name": receiver["name"]}

# ===================== TRANSACTION HISTORY =====================

@api_router.get("/transactions/{user_id}")
async def get_transactions(user_id: str):
    transactions = await db.transactions.find({"user_id": user_id}).sort("created_at", -1).to_list(100)
    result = []
    for tx in transactions:
        tx_dict = {
            "id": tx["id"],
            "user_id": tx["user_id"],
            "type": tx["type"],
            "amount": tx["amount"],
            "currency": tx["currency"],
            "status": tx["status"],
            "from_address": tx.get("from_address"),
            "to_address": tx.get("to_address"),
            "tx_hash": tx.get("tx_hash"),
            "note": tx.get("note"),
            "created_at": str(tx["created_at"]) if tx.get("created_at") else None
        }
        result.append(tx_dict)
    return result

# ===================== ADMIN ROUTES =====================

@api_router.get("/admin/pending-transactions")
async def get_pending_transactions():
    transactions = await db.transactions.find({"status": "pending"}).sort("created_at", -1).to_list(100)
    result = []
    for tx in transactions:
        user = await db.users.find_one({"id": tx["user_id"]})
        tx_dict = {
            "id": tx["id"],
            "user_id": tx["user_id"],
            "type": tx["type"],
            "amount": tx["amount"],
            "currency": tx["currency"],
            "status": tx["status"],
            "from_address": tx.get("from_address"),
            "to_address": tx.get("to_address"),
            "tx_hash": tx.get("tx_hash"),
            "note": tx.get("note"),
            "created_at": tx["created_at"],
            "user_name": user["name"] if user else "Unknown",
            "user_phone": user["phone"] if user else "Unknown"
        }
        result.append(tx_dict)
    return result

@api_router.post("/admin/approve")
async def approve_transaction(req: AdminApproveRequest):
    tx = await db.transactions.find_one({"id": req.transaction_id})
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    
    if tx["status"] != "pending":
        raise HTTPException(status_code=400, detail="Transaction already processed")
    
    if req.action == "approve":
        if tx["type"] == "deposit":
            # Credit USDT to user
            await db.users.update_one(
                {"id": tx["user_id"]},
                {"$inc": {"usdt_balance": tx["amount"]}}
            )
        elif tx["type"] == "withdrawal":
            # Already deducted, just mark as approved
            pass
        
        await db.transactions.update_one(
            {"id": req.transaction_id},
            {"$set": {"status": "approved", "updated_at": datetime.utcnow()}}
        )
        return {"message": "Transaction approved"}
    
    elif req.action == "reject":
        if tx["type"] == "withdrawal":
            # Refund the amount
            await db.users.update_one(
                {"id": tx["user_id"]},
                {"$inc": {"usdt_balance": tx["amount"]}}
            )
        
        await db.transactions.update_one(
            {"id": req.transaction_id},
            {"$set": {"status": "rejected", "updated_at": datetime.utcnow()}}
        )
        return {"message": "Transaction rejected"}
    
    raise HTTPException(status_code=400, detail="Invalid action")

@api_router.get("/admin/all-users")
async def get_all_users():
    users = await db.users.find().to_list(1000)
    return [{
        "id": u["id"],
        "name": u["name"],
        "phone": u["phone"],
        "wallet_address": u["wallet_address"],
        "usdt_balance": u["usdt_balance"],
        "ltg_balance": u["ltg_balance"]
    } for u in users]

# ===================== STAKING ROUTES =====================

@api_router.post("/stake")
async def create_stake(req: StakeRequest):
    user = await db.users.find_one({"id": req.user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    if user["ltg_balance"] < req.amount:
        raise HTTPException(status_code=400, detail="Insufficient LTG balance")
    
    if req.amount < 100:
        raise HTTPException(status_code=400, detail="Minimum stake amount is 100 LTG")
    
    # Deduct LTG from user balance
    await db.users.update_one(
        {"id": req.user_id},
        {"$inc": {"ltg_balance": -req.amount}}
    )
    
    # Create stake
    stake = Stake(
        user_id=req.user_id,
        amount=req.amount
    )
    await db.stakes.insert_one(stake.dict())
    
    # Create transaction
    transaction = Transaction(
        user_id=req.user_id,
        type="stake",
        amount=req.amount,
        currency="LTG",
        status="approved",
        note=f"Staked {req.amount} LTG at 1% daily"
    )
    await db.transactions.insert_one(transaction.dict())
    
    return {
        "message": f"Successfully staked {req.amount} LTG",
        "stake_id": stake.id,
        "daily_reward": req.amount * DAILY_STAKE_REWARD
    }

@api_router.get("/stakes/{user_id}")
async def get_user_stakes(user_id: str):
    stakes = await db.stakes.find({"user_id": user_id}).sort("created_at", -1).to_list(100)
    result = []
    now = datetime.utcnow()
    
    for s in stakes:
        created_at = s["created_at"]
        if isinstance(created_at, str):
            created_at = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
        
        # Calculate days since stake and lock info
        total_seconds_passed = (now - created_at).total_seconds()
        days_since_stake = total_seconds_passed / 86400
        seconds_since_stake = total_seconds_passed
        
        # Lock calculation
        lock_seconds = STAKE_LOCK_DAYS * 86400
        is_locked = seconds_since_stake < lock_seconds
        seconds_remaining = max(0, lock_seconds - seconds_since_stake)
        days_remaining = seconds_remaining / 86400
        
        # Calculate pending rewards
        if s["status"] == "active":
            last_reward = s.get("last_reward_at", s["created_at"])
            if isinstance(last_reward, str):
                last_reward = datetime.fromisoformat(last_reward.replace('Z', '+00:00'))
            
            reward_seconds_passed = (now - last_reward).total_seconds()
            pending_reward = s["amount"] * DAILY_STAKE_REWARD * (reward_seconds_passed / 86400)
        else:
            pending_reward = 0
            reward_seconds_passed = 0
        
        result.append({
            "id": s["id"],
            "amount": s["amount"],
            "daily_reward_rate": DAILY_STAKE_REWARD,
            "total_earned": s.get("total_earned", 0),
            "pending_reward": pending_reward,
            "status": s["status"],
            "created_at": str(s["created_at"]) if s.get("created_at") else None,
            "last_reward_at": str(s.get("last_reward_at", s["created_at"])) if s.get("last_reward_at") or s.get("created_at") else None,
            "is_locked": is_locked,
            "days_remaining": days_remaining,
            "seconds_remaining": seconds_remaining,
            "lock_days": STAKE_LOCK_DAYS,
            "seconds_since_last_reward": reward_seconds_passed
        })
    return result

@api_router.post("/claim-reward")
async def claim_reward(req: ClaimRewardRequest):
    stake = await db.stakes.find_one({"id": req.stake_id, "user_id": req.user_id})
    if not stake:
        raise HTTPException(status_code=404, detail="Stake not found")
    
    if stake["status"] != "active":
        raise HTTPException(status_code=400, detail="Stake is not active")
    
    # Calculate reward
    last_reward = stake.get("last_reward_at", stake["created_at"])
    if isinstance(last_reward, str):
        last_reward = datetime.fromisoformat(last_reward.replace('Z', '+00:00'))
    
    now = datetime.utcnow()
    days_passed = (now - last_reward).total_seconds() / 86400
    reward = stake["amount"] * DAILY_STAKE_REWARD * days_passed
    
    if reward < 0.01:
        raise HTTPException(status_code=400, detail="Not enough reward to claim. Wait longer.")
    
    # Add reward to user's LTG balance
    await db.users.update_one(
        {"id": req.user_id},
        {"$inc": {"ltg_balance": reward}}
    )
    
    # Update stake
    await db.stakes.update_one(
        {"id": req.stake_id},
        {
            "$set": {"last_reward_at": now},
            "$inc": {"total_earned": reward}
        }
    )
    
    # Create transaction
    transaction = Transaction(
        user_id=req.user_id,
        type="stake_reward",
        amount=reward,
        currency="LTG",
        status="approved",
        note=f"Claimed staking reward of {reward:.2f} LTG"
    )
    await db.transactions.insert_one(transaction.dict())
    
    return {"message": f"Claimed {reward:.2f} LTG reward", "reward": reward}

@api_router.post("/unstake")
async def unstake(req: UnstakeRequest):
    stake = await db.stakes.find_one({"id": req.stake_id, "user_id": req.user_id})
    if not stake:
        raise HTTPException(status_code=404, detail="Stake not found")
    
    if stake["status"] != "active":
        raise HTTPException(status_code=400, detail="Stake is already unstaked")
    
    # Check 365-day lock period
    created_at = stake["created_at"]
    if isinstance(created_at, str):
        created_at = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
    
    now = datetime.utcnow()
    days_since_stake = (now - created_at).total_seconds() / 86400
    
    if days_since_stake < STAKE_LOCK_DAYS:
        days_remaining = int(STAKE_LOCK_DAYS - days_since_stake)
        raise HTTPException(
            status_code=400, 
            detail=f"Stake is locked! {days_remaining} days remaining until unlock."
        )
    
    # Calculate any pending reward
    last_reward = stake.get("last_reward_at", stake["created_at"])
    if isinstance(last_reward, str):
        last_reward = datetime.fromisoformat(last_reward.replace('Z', '+00:00'))
    
    days_passed = (now - last_reward).total_seconds() / 86400
    pending_reward = stake["amount"] * DAILY_STAKE_REWARD * days_passed
    
    total_return = stake["amount"] + pending_reward
    
    # Return staked amount + pending reward to user
    await db.users.update_one(
        {"id": req.user_id},
        {"$inc": {"ltg_balance": total_return}}
    )
    
    # Update stake status
    await db.stakes.update_one(
        {"id": req.stake_id},
        {
            "$set": {
                "status": "unstaked",
                "unstaked_at": now
            },
            "$inc": {"total_earned": pending_reward}
        }
    )
    
    # Create transaction
    transaction = Transaction(
        user_id=req.user_id,
        type="unstake",
        amount=total_return,
        currency="LTG",
        status="approved",
        note=f"Unstaked {stake['amount']} LTG + {pending_reward:.2f} LTG reward"
    )
    await db.transactions.insert_one(transaction.dict())
    
    return {
        "message": "Successfully unstaked",
        "staked_amount": stake["amount"],
        "reward": pending_reward,
        "total_returned": total_return
    }

@api_router.get("/staking-info")
async def get_staking_info():
    return {
        "daily_reward_rate": DAILY_STAKE_REWARD,
        "daily_reward_percent": f"{DAILY_STAKE_REWARD * 100}%",
        "min_stake_amount": 100,
        "description": "Earn 1% daily on your staked LTG tokens"
    }

# ===================== SPIN ROUTES =====================

@api_router.post("/spin")
async def spin_wheel(req: SpinRequest):
    user = await db.users.find_one({"id": req.user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    today = datetime.utcnow().strftime("%Y-%m-%d")
    
    # Check if already spun today
    if user.get("last_spin_date") == today:
        raise HTTPException(status_code=400, detail="You already spun today! Come back tomorrow.")
    
    # Random reward from spin wheel
    reward = random.choice(SPIN_REWARDS)
    
    # Update user
    await db.users.update_one(
        {"id": req.user_id},
        {
            "$set": {"last_spin_date": today},
            "$inc": {"ltg_balance": reward, "total_spin_earnings": reward}
        }
    )
    
    # Create transaction if reward > 0
    if reward > 0:
        transaction = Transaction(
            user_id=req.user_id,
            type="spin_reward",
            amount=reward,
            currency="LTG",
            status="approved",
            note=f"Lucky Spin reward: {reward} LTG"
        )
        await db.transactions.insert_one(transaction.dict())
    
    return {
        "reward": reward,
        "message": f"Congratulations! You won {reward} LTG!" if reward > 0 else "Better luck tomorrow!",
        "can_spin_again": False
    }

@api_router.get("/spin-status/{user_id}")
async def get_spin_status(user_id: str):
    user = await db.users.find_one({"id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    today = datetime.utcnow().strftime("%Y-%m-%d")
    can_spin = user.get("last_spin_date") != today
    
    return {
        "can_spin": can_spin,
        "last_spin_date": user.get("last_spin_date"),
        "total_spin_earnings": user.get("total_spin_earnings", 0),
        "spin_rewards": SPIN_REWARDS
    }

# ===================== REFERRAL ROUTES =====================

@api_router.get("/referral-info/{user_id}")
async def get_referral_info(user_id: str):
    user = await db.users.find_one({"id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Get referrals made by this user
    referrals = await db.users.find({"referred_by": user_id}).to_list(100)
    
    return {
        "referral_code": user.get("referral_code", ""),
        "total_referrals": user.get("total_referrals", 0),
        "bonus_per_referral": REFERRAL_BONUS,
        "total_earned": user.get("total_referrals", 0) * REFERRAL_BONUS,
        "referrals": [{"name": r["name"], "date": str(r["created_at"])} for r in referrals]
    }

# ===================== INFO ROUTES =====================

@api_router.get("/")
async def root():
    return {"message": "LTG Lite Gold Token API", "rate": f"1 USDT = {LTG_RATE} LTG"}

@api_router.get("/rate")
async def get_rate():
    return {"rate": LTG_RATE, "description": f"1 USDT = {LTG_RATE} LTG"}

# Include router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
