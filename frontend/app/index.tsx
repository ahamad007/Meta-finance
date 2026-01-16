import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView,
  ActivityIndicator, Alert, Modal, Dimensions, Platform,
  KeyboardAvoidingView, Clipboard, Animated, Share, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as LocalAuthentication from 'expo-local-authentication';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const { width } = Dimensions.get('window');
const LOGO = require('../assets/logo.jpg');

// Countries list
const COUNTRIES = [
  'Afghanistan', 'Albania', 'Algeria', 'Argentina', 'Australia', 'Austria', 'Bangladesh', 
  'Belgium', 'Brazil', 'Canada', 'China', 'Colombia', 'Denmark', 'Egypt', 'Finland', 
  'France', 'Germany', 'Ghana', 'Greece', 'Hong Kong', 'India', 'Indonesia', 'Iran', 
  'Iraq', 'Ireland', 'Israel', 'Italy', 'Japan', 'Jordan', 'Kenya', 'Kuwait', 'Malaysia', 
  'Mexico', 'Morocco', 'Nepal', 'Netherlands', 'New Zealand', 'Nigeria', 'Norway', 
  'Pakistan', 'Philippines', 'Poland', 'Portugal', 'Qatar', 'Romania', 'Russia', 
  'Saudi Arabia', 'Singapore', 'South Africa', 'South Korea', 'Spain', 'Sri Lanka', 
  'Sweden', 'Switzerland', 'Taiwan', 'Thailand', 'Turkey', 'UAE', 'UK', 'USA', 
  'Ukraine', 'Vietnam', 'Other'
];

interface User {
  id: string; phone: string; name: string; email: string; country: string;
  email_verified: boolean; wallet_address: string; referral_code: string;
  usdt_balance: number; ltg_balance: number; total_referrals: number;
  last_spin_date: string | null; total_spin_earnings: number;
}

interface Stake {
  id: string; amount: number; pending_reward: number; total_earned: number;
  status: string; is_locked: boolean; days_remaining: number;
  seconds_remaining: number; lock_days: number; daily_reward_rate: number;
}

interface Transaction {
  id: string; type: string; amount: number; currency: string;
  status: string; note?: string; created_at: string;
}

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [screen, setScreen] = useState<'lock' | 'login' | 'register' | 'otp' | 'home' | 'admin'>('lock');
  const [activeTab, setActiveTab] = useState<'home' | 'spin' | 'refer' | 'stake' | 'history'>('home');

  // Auth & OTP
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);

  // Data
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [stakes, setStakes] = useState<Stake[]>([]);
  const [masterWallet, setMasterWallet] = useState('');
  const [canSpin, setCanSpin] = useState(true);
  const [referralInfo, setReferralInfo] = useState<any>(null);
  const [depositCurrency, setDepositCurrency] = useState<'USDT' | 'BNB'>('USDT');

  // Live rewards
  const [liveRewards, setLiveRewards] = useState<{[key: string]: number}>({});
  const [lockTimers, setLockTimers] = useState<{[key: string]: number}>({});

  // Modals
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [showSellModal, setShowSellModal] = useState(false);
  const [showStakeModal, setShowStakeModal] = useState(false);
  const [showSendModal, setShowSendModal] = useState(false);

  // Form
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [sendToAddress, setSendToAddress] = useState('');
  const [pendingTx, setPendingTx] = useState<any[]>([]);

  // Animation
  const spinAnim = useRef(new Animated.Value(0)).current;
  const [isSpinning, setIsSpinning] = useState(false);

  useEffect(() => { checkBiometricAvailability(); }, []);

  useEffect(() => {
    if (!user || stakes.length === 0) return;
    const interval = setInterval(() => {
      const newLiveRewards: {[key: string]: number} = {};
      const newLockTimers: {[key: string]: number} = {};
      stakes.forEach(stake => {
        if (stake.status === 'active') {
          const rewardPerSecond = (stake.amount * stake.daily_reward_rate) / 86400;
          const currentReward = liveRewards[stake.id] || stake.pending_reward;
          newLiveRewards[stake.id] = currentReward + rewardPerSecond;
          const currentLockTime = lockTimers[stake.id] !== undefined ? lockTimers[stake.id] : stake.seconds_remaining;
          newLockTimers[stake.id] = Math.max(0, currentLockTime - 1);
        }
      });
      setLiveRewards(newLiveRewards);
      setLockTimers(newLockTimers);
    }, 1000);
    return () => clearInterval(interval);
  }, [user, stakes]);

  useEffect(() => {
    const newLiveRewards: {[key: string]: number} = {};
    const newLockTimers: {[key: string]: number} = {};
    stakes.forEach(stake => {
      newLiveRewards[stake.id] = stake.pending_reward;
      newLockTimers[stake.id] = stake.seconds_remaining;
    });
    setLiveRewards(newLiveRewards);
    setLockTimers(newLockTimers);
  }, [stakes]);

  useEffect(() => {
    if (user) {
      fetchTransactions(); fetchStakes(); fetchSpinStatus(); fetchReferralInfo();
    }
  }, [user]);

  useEffect(() => { if (isAuthenticated) fetchMasterWallet(); }, [isAuthenticated]);

  const checkBiometricAvailability = async () => {
    const compatible = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (compatible && enrolled) authenticateWithBiometric();
    else { setIsAuthenticated(true); setScreen('login'); }
  };

  const authenticateWithBiometric = async () => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock LTG Wallet',
        subtitle: 'Use fingerprint to access your wallet',
        disableDeviceFallback: false,
      });
      if (result.success) { setIsAuthenticated(true); setScreen('login'); }
      else Alert.alert('Authentication Failed', 'Please try again');
    } catch (error) {
      setIsAuthenticated(true); setScreen('login');
    }
  };

  const fetchMasterWallet = async () => {
    try { const res = await fetch(`${API_URL}/api/master-wallet`); const data = await res.json(); setMasterWallet(data.master_wallet); } catch (err) { console.error(err); }
  };

  const fetchUserData = async (userId: string) => {
    try { const res = await fetch(`${API_URL}/api/user/${userId}`); const data = await res.json(); setUser(data); } catch (err) { console.error(err); }
  };

  const fetchTransactions = async () => {
    if (!user) return;
    try { const res = await fetch(`${API_URL}/api/transactions/${user.id}`); const data = await res.json(); setTransactions(data); } catch (err) { console.error(err); }
  };

  const fetchStakes = async () => {
    if (!user) return;
    try { const res = await fetch(`${API_URL}/api/stakes/${user.id}`); const data = await res.json(); setStakes(data); } catch (err) { console.error(err); }
  };

  const fetchSpinStatus = async () => {
    if (!user) return;
    try { const res = await fetch(`${API_URL}/api/spin-status/${user.id}`); const data = await res.json(); setCanSpin(data.can_spin); } catch (err) { console.error(err); }
  };

  const fetchReferralInfo = async () => {
    if (!user) return;
    try { const res = await fetch(`${API_URL}/api/referral-info/${user.id}`); const data = await res.json(); setReferralInfo(data); } catch (err) { console.error(err); }
  };

  const sendOTP = async () => {
    if (!email || !email.includes('@')) { Alert.alert('Error', 'Enter valid email'); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/send-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to send OTP');
      Alert.alert('OTP Sent', 'Check your email for verification code');
      setOtpSent(true);
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const verifyOTP = async () => {
    if (!otp || otp.length !== 6) { Alert.alert('Error', 'Enter 6-digit OTP'); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/verify-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Invalid OTP');
      Alert.alert('Verified!', 'Email verified successfully');
      setEmailVerified(true);
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleRegister = async () => {
    if (!phone || !pin || !name || !email || !country) { Alert.alert('Error', 'Please fill all fields'); return; }
    if (pin.length !== 6) { Alert.alert('Error', 'PIN must be 6 digits'); return; }
    if (!emailVerified) { Alert.alert('Error', 'Please verify your email first'); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin, name, email, country, referral_code: referralCode || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Registration failed');
      setUser(data);
      setScreen('home');
      Alert.alert('Success', referralCode ? 'You got 1000 LTG bonus!' : 'Account created!');
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleLogin = async () => {
    if (!phone || !pin) { Alert.alert('Error', 'Enter phone and PIN'); return; }
    if (pin.length !== 6) { Alert.alert('Error', 'PIN must be 6 digits'); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Login failed');
      setUser(data);
      setScreen('home');
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleSpin = async () => {
    if (!canSpin || isSpinning) return;
    setIsSpinning(true);
    spinAnim.setValue(0);
    Animated.timing(spinAnim, { toValue: 10, duration: 3000, useNativeDriver: true }).start();
    try {
      const res = await fetch(`${API_URL}/api/spin`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id }),
      });
      const data = await res.json();
      setTimeout(() => {
        setIsSpinning(false);
        setCanSpin(false);
        fetchUserData(user!.id);
        fetchTransactions();
        Alert.alert(data.reward > 0 ? 'Congratulations!' : 'Better luck tomorrow!', 
          data.reward > 0 ? `You won ${data.reward} LTG!` : 'Try again tomorrow.');
      }, 3000);
    } catch (err: any) { setIsSpinning(false); Alert.alert('Error', err.message); }
  };

  const shareReferralCode = async () => {
    try {
      await Share.share({ message: `Join LTG Wallet and get 1000 LTG FREE! Use my referral code: ${user?.referral_code}` });
    } catch (error) { console.error(error); }
  };

  const handleDeposit = async () => {
    if (!amount || !txHash) { Alert.alert('Error', 'Fill all fields'); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/deposit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount), tx_hash: txHash, currency: depositCurrency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed');
      Alert.alert('Success', `${depositCurrency} deposit submitted!`);
      setShowDepositModal(false); setAmount(''); setTxHash('');
      fetchTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleWithdraw = async () => {
    if (!amount || !withdrawAddress) { Alert.alert('Error', 'Fill all fields'); return; }
    if (parseFloat(amount) < 5) { Alert.alert('Error', 'Minimum withdrawal is 5 USDT'); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/withdraw`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount), to_address: withdrawAddress }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed');
      Alert.alert('Success', 'Withdrawal submitted!');
      setShowWithdrawModal(false); setAmount(''); setWithdrawAddress('');
      fetchUserData(user!.id); fetchTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleBuyLTG = async () => {
    if (!amount) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/buy-ltg`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed');
      Alert.alert('Success', data.message);
      setShowBuyModal(false); setAmount('');
      fetchUserData(user!.id); fetchTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleSellLTG = async () => {
    if (!amount) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/sell-ltg`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed');
      Alert.alert('Success', data.message);
      setShowSellModal(false); setAmount('');
      fetchUserData(user!.id); fetchTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleStake = async () => {
    if (!amount || parseFloat(amount) < 100) { Alert.alert('Error', 'Minimum 100 LTG'); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/stake`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed');
      Alert.alert('Success', `Staked ${amount} LTG for 365 days!`);
      setShowStakeModal(false); setAmount('');
      fetchUserData(user!.id); fetchStakes(); fetchTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleUnstake = async (stakeId: string, isLocked: boolean, daysRemaining: number) => {
    if (isLocked) { Alert.alert('Locked', `${Math.ceil(daysRemaining)} days remaining`); return; }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/unstake`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, stake_id: stakeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed');
      Alert.alert('Success', `Received ${data.total_returned.toFixed(2)} LTG`);
      fetchUserData(user!.id); fetchStakes(); fetchTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const handleSendLTG = async () => {
    if (!amount || !sendToAddress) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/send-ltg`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from_user_id: user?.id, to_wallet_address: sendToAddress, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed');
      Alert.alert('Success', data.message);
      setShowSendModal(false); setAmount(''); setSendToAddress('');
      fetchUserData(user!.id); fetchTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const copyToClipboard = (text: string) => { Clipboard.setString(text); Alert.alert('Copied!'); };
  const logout = () => { setUser(null); setScreen('login'); setPhone(''); setPin(''); setName(''); setEmail(''); setCountry(''); setOtp(''); setOtpSent(false); setEmailVerified(false); setActiveTab('home'); };
  const fetchPendingTransactions = async () => { try { const res = await fetch(`${API_URL}/api/admin/pending-transactions`); const data = await res.json(); setPendingTx(data); } catch (err) { console.error(err); } };
  const handleAdminApprove = async (txId: string, action: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/approve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transaction_id: txId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      Alert.alert('Success', data.message);
      fetchPendingTransactions();
    } catch (err: any) { Alert.alert('Error', err.message); }
    setLoading(false);
  };

  const formatLockTime = (seconds: number) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    return days > 0 ? `${days}d ${hours}h ${mins}m` : `${hours}h ${mins}m ${secs}s`;
  };

  const totalStaked = stakes.filter(s => s.status === 'active').reduce((sum, s) => sum + s.amount, 0);
  const spinRotation = spinAnim.interpolate({ inputRange: [0, 10], outputRange: ['0deg', '3600deg'] });

  // LOCK SCREEN
  const renderLockScreen = () => (
    <View style={styles.lockContainer}>
      <Image source={LOGO} style={styles.logoImage} />
      <Text style={styles.logoText}>LTG Wallet</Text>
      <View style={styles.fingerprintBox}>
        <Ionicons name="finger-print" size={80} color="#FFD700" />
        <Text style={styles.fingerprintText}>Touch to Unlock</Text>
      </View>
      <TouchableOpacity style={styles.unlockBtn} onPress={authenticateWithBiometric}>
        <Text style={styles.unlockBtnText}>Unlock with Fingerprint</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.skipBtn} onPress={() => { setIsAuthenticated(true); setScreen('login'); }}>
        <Text style={styles.skipBtnText}>Skip</Text>
      </TouchableOpacity>
    </View>
  );

  // AUTH SCREEN
  const renderAuth = () => (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.authContainer}>
        <Image source={LOGO} style={styles.logoImageSmall} />
        <Text style={styles.logoText}>LTG Wallet</Text>
        <Text style={styles.logoSubtext}>Lite Gold Token</Text>

        <View style={styles.formContainer}>
          <Text style={styles.formTitle}>{screen === 'login' ? 'Login' : 'Create Account'}</Text>

          {screen === 'register' && (
            <>
              <TextInput style={styles.input} placeholder="Full Name" placeholderTextColor="#666" value={name} onChangeText={setName} />
              
              {/* Email with OTP */}
              <View style={styles.otpRow}>
                <TextInput style={[styles.input, {flex: 1, marginRight: 8}]} placeholder="Email Address" placeholderTextColor="#666" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} editable={!emailVerified} />
                {!emailVerified && (
                  <TouchableOpacity style={styles.otpBtn} onPress={sendOTP} disabled={loading || otpSent}>
                    <Text style={styles.otpBtnText}>{otpSent ? 'Sent' : 'Send OTP'}</Text>
                  </TouchableOpacity>
                )}
                {emailVerified && <Ionicons name="checkmark-circle" size={28} color="#4CAF50" />}
              </View>
              
              {otpSent && !emailVerified && (
                <View style={styles.otpRow}>
                  <TextInput style={[styles.input, {flex: 1, marginRight: 8}]} placeholder="Enter 6-digit OTP" placeholderTextColor="#666" keyboardType="numeric" maxLength={6} value={otp} onChangeText={setOtp} />
                  <TouchableOpacity style={styles.verifyBtn} onPress={verifyOTP} disabled={loading}>
                    <Text style={styles.verifyBtnText}>Verify</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Country Selector */}
              <TouchableOpacity style={styles.input} onPress={() => setShowCountryPicker(true)}>
                <Text style={country ? styles.inputText : styles.placeholderText}>{country || 'Select Country'}</Text>
              </TouchableOpacity>

              <TextInput style={styles.input} placeholder="Referral Code (Optional)" placeholderTextColor="#666" value={referralCode} onChangeText={setReferralCode} autoCapitalize="characters" />
              {referralCode && <Text style={styles.bonusHint}>You'll get 1000 LTG bonus!</Text>}
            </>
          )}

          <TextInput style={styles.input} placeholder="Phone Number" placeholderTextColor="#666" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <TextInput style={styles.input} placeholder="6-Digit PIN" placeholderTextColor="#666" keyboardType="numeric" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />

          <TouchableOpacity style={styles.primaryBtn} onPress={screen === 'login' ? handleLogin : handleRegister} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>{screen === 'login' ? 'Login' : 'Register'}</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={styles.secondaryBtn} onPress={() => { setScreen(screen === 'login' ? 'register' : 'login'); setOtpSent(false); setEmailVerified(false); setOtp(''); }}>
            <Text style={styles.secondaryBtnText}>{screen === 'login' ? "Don't have account? Register" : 'Already have account? Login'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.adminBtn} onPress={() => { setScreen('admin'); fetchPendingTransactions(); }}>
            <Ionicons name="settings" size={16} color="#FFD700" />
            <Text style={styles.adminBtnText}> Admin Panel</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Country Picker Modal */}
      <Modal visible={showCountryPicker} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.pickerModal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Country</Text>
              <TouchableOpacity onPress={() => setShowCountryPicker(false)}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
            </View>
            <ScrollView style={{maxHeight: 400}}>
              {COUNTRIES.map((c) => (
                <TouchableOpacity key={c} style={styles.countryItem} onPress={() => { setCountry(c); setShowCountryPicker(false); }}>
                  <Text style={styles.countryText}>{c}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );

  // HOME SCREEN
  const renderHome = () => (
    <View style={styles.homeContent}>
      <View style={styles.balanceCard}>
        <View style={styles.balanceHeader}>
          <Image source={LOGO} style={styles.miniLogo} />
          <TouchableOpacity onPress={logout}><Ionicons name="log-out-outline" size={24} color="#FFD700" /></TouchableOpacity>
        </View>
        <Text style={styles.welcomeText}>Welcome, {user?.name}</Text>
        <View style={styles.balanceRow}>
          <View style={styles.balanceItem}>
            <Text style={styles.balanceLabel}>USDT</Text>
            <Text style={styles.balanceValue}>${user?.usdt_balance.toFixed(2)}</Text>
          </View>
          <View style={styles.balanceDivider} />
          <View style={styles.balanceItem}>
            <Text style={styles.balanceLabel}>LTG</Text>
            <Text style={styles.balanceValueGold}>{user?.ltg_balance.toFixed(0)}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.walletBox} onPress={() => copyToClipboard(user?.wallet_address || '')}>
          <Text style={styles.walletLabel}>Wallet Address</Text>
          <Text style={styles.walletAddress}>{user?.wallet_address}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.actionsGrid}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowDepositModal(true)}>
          <Ionicons name="arrow-down-circle" size={28} color="#4CAF50" />
          <Text style={styles.actionText}>Deposit</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowWithdrawModal(true)}>
          <Ionicons name="arrow-up-circle" size={28} color="#F44336" />
          <Text style={styles.actionText}>Withdraw</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowBuyModal(true)}>
          <Ionicons name="cart" size={28} color="#2196F3" />
          <Text style={styles.actionText}>Buy</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowSellModal(true)}>
          <Ionicons name="cash" size={28} color="#FF9800" />
          <Text style={styles.actionText}>Sell</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowSendModal(true)}>
          <Ionicons name="send" size={28} color="#9C27B0" />
          <Text style={styles.actionText}>Send</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => copyToClipboard(user?.wallet_address || '')}>
          <Ionicons name="download" size={28} color="#00BCD4" />
          <Text style={styles.actionText}>Receive</Text>
        </TouchableOpacity>
      </View>

      {totalStaked > 0 && (
        <View style={styles.stakingBanner}>
          <Ionicons name="lock-closed" size={24} color="#FFD700" />
          <Text style={styles.stakingBannerText}>Staked: {totalStaked.toFixed(0)} LTG | 1% Daily</Text>
        </View>
      )}
    </View>
  );

  // SPIN SCREEN
  const renderSpin = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Lucky Spin</Text>
      <View style={styles.spinContainer}>
        <Animated.View style={[styles.spinWheel, { transform: [{ rotate: spinRotation }] }]}>
          <Ionicons name="diamond" size={60} color="#FFD700" />
        </Animated.View>
        <TouchableOpacity style={[styles.spinBtn, !canSpin && styles.spinBtnDisabled]} onPress={handleSpin} disabled={!canSpin || isSpinning}>
          <Text style={styles.spinBtnText}>{isSpinning ? 'Spinning...' : canSpin ? 'SPIN!' : 'Tomorrow'}</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.spinInfo}>Total Won: {user?.total_spin_earnings || 0} LTG</Text>
    </View>
  );

  // REFER SCREEN
  const renderRefer = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Refer & Earn</Text>
      <View style={styles.referCard}>
        <Text style={styles.referCodeLabel}>Your Code</Text>
        <Text style={styles.referCode}>{user?.referral_code}</Text>
        <View style={styles.referActions}>
          <TouchableOpacity style={styles.referCopyBtn} onPress={() => copyToClipboard(user?.referral_code || '')}>
            <Text style={styles.referBtnText}>Copy</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.referShareBtn} onPress={shareReferralCode}>
            <Text style={styles.referBtnText}>Share</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.referStats}>
        <Text style={styles.referStatText}>Referrals: {referralInfo?.total_referrals || 0}</Text>
        <Text style={styles.referStatText}>Earned: {referralInfo?.total_earned || 0} LTG</Text>
      </View>
    </View>
  );

  // STAKE SCREEN
  const renderStake = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Stake LTG</Text>
      <Text style={styles.tabSubtitle}>1% Daily | 365 Day Lock</Text>
      <TouchableOpacity style={styles.stakeBtn} onPress={() => setShowStakeModal(true)}>
        <Text style={styles.stakeBtnText}>+ Stake LTG</Text>
      </TouchableOpacity>
      <ScrollView style={styles.stakesList}>
        {stakes.filter(s => s.status === 'active').map((stake) => {
          const reward = liveRewards[stake.id] || stake.pending_reward;
          const lockTime = lockTimers[stake.id] !== undefined ? lockTimers[stake.id] : stake.seconds_remaining;
          return (
            <View key={stake.id} style={styles.stakeCard}>
              <Text style={styles.stakeAmount}>{stake.amount} LTG</Text>
              <View style={styles.liveRewardBox}>
                <Text style={styles.liveRewardValue}>+{reward.toFixed(6)} LTG</Text>
                <View style={styles.liveIndicator}><Text style={styles.liveText}>LIVE</Text></View>
              </View>
              {lockTime > 0 && <Text style={styles.lockTimer}>Unlock: {formatLockTime(lockTime)}</Text>}
              <TouchableOpacity style={[styles.unstakeBtn, lockTime > 0 && styles.disabledBtn]} onPress={() => handleUnstake(stake.id, lockTime > 0, lockTime / 86400)}>
                <Text style={styles.unstakeBtnText}>{lockTime > 0 ? 'Locked' : 'Unstake'}</Text>
              </TouchableOpacity>
            </View>
          );
        })}
        {stakes.filter(s => s.status === 'active').length === 0 && <Text style={styles.emptyText}>No active stakes</Text>}
      </ScrollView>
    </View>
  );

  // HISTORY SCREEN
  const renderHistory = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>History</Text>
      <ScrollView style={styles.historyList}>
        {transactions.map((tx) => (
          <View key={tx.id} style={styles.txCard}>
            <Ionicons name={['deposit','receive','buy','stake_reward','spin_reward','signup_bonus','referral_bonus','unstake'].includes(tx.type) ? 'arrow-down' : 'arrow-up'} size={20} color={['deposit','receive','buy','stake_reward','spin_reward','signup_bonus','referral_bonus','unstake'].includes(tx.type) ? '#4CAF50' : '#F44336'} />
            <View style={styles.txInfo}>
              <Text style={styles.txType}>{tx.type.replace('_', ' ').toUpperCase()}</Text>
              <Text style={styles.txNote}>{tx.note}</Text>
            </View>
            <Text style={styles.txAmount}>{tx.amount.toFixed(0)} {tx.currency}</Text>
          </View>
        ))}
        {transactions.length === 0 && <Text style={styles.emptyText}>No transactions</Text>}
      </ScrollView>
    </View>
  );

  // ADMIN SCREEN
  const renderAdmin = () => (
    <View style={styles.adminContainer}>
      <View style={styles.adminHeader}>
        <TouchableOpacity onPress={() => setScreen('login')}><Ionicons name="arrow-back" size={24} color="#FFD700" /></TouchableOpacity>
        <Text style={styles.adminTitle}>Admin</Text>
        <TouchableOpacity onPress={fetchPendingTransactions}><Ionicons name="refresh" size={24} color="#FFD700" /></TouchableOpacity>
      </View>
      <ScrollView>
        {pendingTx.map((tx) => (
          <View key={tx.id} style={styles.adminCard}>
            <Text style={styles.adminCardType}>{tx.type.toUpperCase()} - {tx.amount} {tx.currency}</Text>
            <Text style={styles.adminCardUser}>{tx.user_name} ({tx.user_phone})</Text>
            <View style={styles.adminActions}>
              <TouchableOpacity style={styles.approveBtn} onPress={() => handleAdminApprove(tx.id, 'approve')}><Text style={styles.approveBtnText}>Approve</Text></TouchableOpacity>
              <TouchableOpacity style={styles.rejectBtn} onPress={() => handleAdminApprove(tx.id, 'reject')}><Text style={styles.rejectBtnText}>Reject</Text></TouchableOpacity>
            </View>
          </View>
        ))}
        {pendingTx.length === 0 && <Text style={styles.emptyText}>No pending transactions</Text>}
      </ScrollView>
    </View>
  );

  // MODAL HELPER
  const renderModal = (visible: boolean, onClose: () => void, title: string, content: React.ReactNode) => (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalContainer}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{title}</Text>
              <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
            </View>
            {content}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );

  // MAIN RENDER
  if (screen === 'lock' && !isAuthenticated) return <SafeAreaView style={styles.container}><StatusBar style="light" />{renderLockScreen()}</SafeAreaView>;
  if (screen === 'login' || screen === 'register') return <SafeAreaView style={styles.container}><StatusBar style="light" />{renderAuth()}</SafeAreaView>;
  if (screen === 'admin') return <SafeAreaView style={styles.container}><StatusBar style="light" />{renderAdmin()}</SafeAreaView>;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <ScrollView style={styles.mainContent}>
        {activeTab === 'home' && renderHome()}
        {activeTab === 'spin' && renderSpin()}
        {activeTab === 'refer' && renderRefer()}
        {activeTab === 'stake' && renderStake()}
        {activeTab === 'history' && renderHistory()}
      </ScrollView>
      <View style={styles.bottomNav}>
        {[{key:'home',icon:'home',label:'Home'},{key:'spin',icon:'sync',label:'Spin'},{key:'refer',icon:'people',label:'Refer'},{key:'stake',icon:'lock-closed',label:'Stake'},{key:'history',icon:'time',label:'History'}].map((tab) => (
          <TouchableOpacity key={tab.key} style={styles.navItem} onPress={() => setActiveTab(tab.key as any)}>
            <Ionicons name={activeTab === tab.key ? tab.icon as any : `${tab.icon}-outline` as any} size={24} color={activeTab === tab.key ? '#FFD700' : '#888'} />
            <Text style={[styles.navText, activeTab === tab.key && styles.navTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Deposit Modal */}
      {renderModal(showDepositModal, () => setShowDepositModal(false), 'Deposit', (
        <>
          <View style={styles.currencyToggle}>
            <TouchableOpacity style={[styles.currencyBtn, depositCurrency === 'USDT' && styles.currencyBtnActive]} onPress={() => setDepositCurrency('USDT')}><Text style={styles.currencyBtnText}>USDT</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.currencyBtn, depositCurrency === 'BNB' && styles.currencyBtnActive]} onPress={() => setDepositCurrency('BNB')}><Text style={styles.currencyBtnText}>BNB</Text></TouchableOpacity>
          </View>
          <View style={styles.depositInfo}>
            <Text style={styles.depositLabel}>Send {depositCurrency} (BEP20/BSC) to:</Text>
            <TouchableOpacity onPress={() => copyToClipboard(masterWallet)}><Text style={styles.depositAddress}>{masterWallet}</Text></TouchableOpacity>
            <Text style={styles.networkWarning}>BSC Network Only!</Text>
          </View>
          <TextInput style={styles.input} placeholder={`Amount (${depositCurrency})`} placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          <TextInput style={styles.input} placeholder="Transaction Hash" placeholderTextColor="#666" value={txHash} onChangeText={setTxHash} />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleDeposit} disabled={loading}>{loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Submit</Text>}</TouchableOpacity>
        </>
      ))}

      {/* Withdraw Modal */}
      {renderModal(showWithdrawModal, () => setShowWithdrawModal(false), 'Withdraw USDT', (
        <>
          <Text style={styles.modalBalance}>Balance: ${user?.usdt_balance.toFixed(2)}</Text>
          <Text style={styles.minWithdraw}>Minimum Withdrawal: 5 USDT</Text>
          <TextInput style={styles.input} placeholder="Amount (min 5 USDT)" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          <TextInput style={styles.input} placeholder="Your BEP20/BSC Address" placeholderTextColor="#666" value={withdrawAddress} onChangeText={setWithdrawAddress} />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleWithdraw} disabled={loading}>{loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Submit</Text>}</TouchableOpacity>
        </>
      ))}

      {/* Buy Modal */}
      {renderModal(showBuyModal, () => setShowBuyModal(false), 'Buy LTG', (
        <>
          <Text style={styles.modalBalance}>Rate: 1 USDT = 1000 LTG</Text>
          <TextInput style={styles.input} placeholder="LTG Amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          {amount && <Text style={styles.conversionHint}>Cost: {(parseFloat(amount || '0') / 1000).toFixed(4)} USDT</Text>}
          <TouchableOpacity style={styles.primaryBtn} onPress={handleBuyLTG} disabled={loading}>{loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Buy</Text>}</TouchableOpacity>
        </>
      ))}

      {/* Sell Modal */}
      {renderModal(showSellModal, () => setShowSellModal(false), 'Sell LTG', (
        <>
          <Text style={styles.modalBalance}>Balance: {user?.ltg_balance.toFixed(0)} LTG</Text>
          <TextInput style={styles.input} placeholder="LTG Amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          {amount && <Text style={styles.conversionHint}>You get: {(parseFloat(amount || '0') / 1000).toFixed(4)} USDT</Text>}
          <TouchableOpacity style={styles.primaryBtn} onPress={handleSellLTG} disabled={loading}>{loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Sell</Text>}</TouchableOpacity>
        </>
      ))}

      {/* Stake Modal */}
      {renderModal(showStakeModal, () => setShowStakeModal(false), 'Stake LTG', (
        <>
          <Text style={styles.stakeWarning}>365 Day Lock Period!</Text>
          <Text style={styles.modalBalance}>1% Daily | Min: 100 LTG</Text>
          <TextInput style={styles.input} placeholder="Amount (min 100)" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          {amount && parseFloat(amount) >= 100 && <Text style={styles.conversionHint}>Daily: {(parseFloat(amount) * 0.01).toFixed(2)} LTG | Year: {(parseFloat(amount) * 3.65).toFixed(0)} LTG</Text>}
          <TouchableOpacity style={styles.primaryBtn} onPress={handleStake} disabled={loading}>{loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Stake</Text>}</TouchableOpacity>
        </>
      ))}

      {/* Send Modal */}
      {renderModal(showSendModal, () => setShowSendModal(false), 'Send LTG', (
        <>
          <Text style={styles.modalBalance}>Balance: {user?.ltg_balance.toFixed(0)} LTG</Text>
          <TextInput style={styles.input} placeholder="Recipient Address (LTG-...)" placeholderTextColor="#666" value={sendToAddress} onChangeText={setSendToAddress} />
          <TextInput style={styles.input} placeholder="Amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleSendLTG} disabled={loading}>{loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Send</Text>}</TouchableOpacity>
        </>
      ))}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0a' },
  lockContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  logoImage: { width: 120, height: 120, borderRadius: 60, marginBottom: 16 },
  logoImageSmall: { width: 80, height: 80, borderRadius: 40, marginBottom: 8 },
  miniLogo: { width: 40, height: 40, borderRadius: 20 },
  logoText: { fontSize: 28, fontWeight: 'bold', color: '#FFD700', marginBottom: 4 },
  logoSubtext: { fontSize: 14, color: '#888' },
  fingerprintBox: { marginTop: 40, alignItems: 'center' },
  fingerprintText: { color: '#888', fontSize: 16, marginTop: 16 },
  unlockBtn: { backgroundColor: '#FFD700', paddingHorizontal: 32, paddingVertical: 14, borderRadius: 30, marginTop: 40 },
  unlockBtnText: { color: '#000', fontSize: 16, fontWeight: 'bold' },
  skipBtn: { marginTop: 20 },
  skipBtnText: { color: '#666' },
  authContainer: { flexGrow: 1, padding: 24, alignItems: 'center' },
  formContainer: { width: '100%', backgroundColor: '#1a1a1a', padding: 24, borderRadius: 16, marginTop: 24 },
  formTitle: { fontSize: 22, fontWeight: 'bold', color: '#fff', marginBottom: 20, textAlign: 'center' },
  input: { backgroundColor: '#0a0a0a', borderRadius: 12, padding: 14, fontSize: 16, color: '#fff', marginBottom: 12, borderWidth: 1, borderColor: '#333' },
  inputText: { color: '#fff', fontSize: 16 },
  placeholderText: { color: '#666', fontSize: 16 },
  otpRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  otpBtn: { backgroundColor: '#333', paddingHorizontal: 16, paddingVertical: 14, borderRadius: 12 },
  otpBtnText: { color: '#FFD700', fontWeight: 'bold' },
  verifyBtn: { backgroundColor: '#4CAF50', paddingHorizontal: 16, paddingVertical: 14, borderRadius: 12 },
  verifyBtnText: { color: '#fff', fontWeight: 'bold' },
  bonusHint: { color: '#4CAF50', fontSize: 12, marginTop: -8, marginBottom: 12, textAlign: 'center' },
  primaryBtn: { backgroundColor: '#FFD700', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 8 },
  primaryBtnText: { color: '#000', fontSize: 16, fontWeight: 'bold' },
  secondaryBtn: { padding: 16, alignItems: 'center' },
  secondaryBtnText: { color: '#FFD700', fontSize: 14 },
  adminBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', padding: 12 },
  adminBtnText: { color: '#FFD700', fontSize: 14 },
  mainContent: { flex: 1 },
  homeContent: { padding: 16 },
  balanceCard: { backgroundColor: '#1a1a1a', borderRadius: 20, padding: 20 },
  balanceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  welcomeText: { fontSize: 16, color: '#888', marginBottom: 16 },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginBottom: 16 },
  balanceItem: { alignItems: 'center', flex: 1 },
  balanceDivider: { width: 1, height: 40, backgroundColor: '#333' },
  balanceLabel: { fontSize: 12, color: '#888', marginBottom: 4 },
  balanceValue: { fontSize: 24, fontWeight: 'bold', color: '#4CAF50' },
  balanceValueGold: { fontSize: 24, fontWeight: 'bold', color: '#FFD700' },
  walletBox: { backgroundColor: '#0a0a0a', padding: 12, borderRadius: 12 },
  walletLabel: { fontSize: 11, color: '#888', marginBottom: 4 },
  walletAddress: { fontSize: 12, color: '#FFD700', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 16 },
  actionBtn: { width: '31%', backgroundColor: '#1a1a1a', borderRadius: 14, padding: 14, alignItems: 'center', marginBottom: 10 },
  actionText: { color: '#fff', fontSize: 11, marginTop: 6 },
  stakingBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a2a1a', borderRadius: 12, padding: 14, marginTop: 12 },
  stakingBannerText: { color: '#FFD700', marginLeft: 10, fontSize: 14 },
  bottomNav: { flexDirection: 'row', backgroundColor: '#1a1a1a', paddingVertical: 8, paddingBottom: Platform.OS === 'ios' ? 20 : 8, borderTopWidth: 1, borderTopColor: '#333' },
  navItem: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  navText: { fontSize: 10, color: '#888', marginTop: 4 },
  navTextActive: { color: '#FFD700' },
  tabContent: { padding: 16 },
  tabTitle: { fontSize: 22, fontWeight: 'bold', color: '#fff', marginBottom: 6 },
  tabSubtitle: { fontSize: 14, color: '#888', marginBottom: 16 },
  spinContainer: { alignItems: 'center', marginVertical: 30 },
  spinWheel: { width: 150, height: 150, borderRadius: 75, backgroundColor: '#1a1a1a', borderWidth: 4, borderColor: '#FFD700', justifyContent: 'center', alignItems: 'center' },
  spinBtn: { marginTop: 24, backgroundColor: '#FFD700', paddingHorizontal: 40, paddingVertical: 14, borderRadius: 30 },
  spinBtnDisabled: { backgroundColor: '#666' },
  spinBtnText: { color: '#000', fontSize: 18, fontWeight: 'bold' },
  spinInfo: { textAlign: 'center', color: '#888', marginTop: 16 },
  referCard: { backgroundColor: '#1a1a1a', borderRadius: 16, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: '#FFD700' },
  referCodeLabel: { color: '#888', fontSize: 14 },
  referCode: { color: '#FFD700', fontSize: 32, fontWeight: 'bold', letterSpacing: 4, marginVertical: 10 },
  referActions: { flexDirection: 'row', gap: 12 },
  referCopyBtn: { backgroundColor: '#333', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 20 },
  referShareBtn: { backgroundColor: '#4CAF50', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 20 },
  referBtnText: { color: '#fff', fontWeight: 'bold' },
  referStats: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 20 },
  referStatText: { color: '#888', fontSize: 14 },
  stakeBtn: { backgroundColor: '#FFD700', borderRadius: 12, padding: 14, alignItems: 'center', marginBottom: 16 },
  stakeBtnText: { color: '#000', fontSize: 16, fontWeight: 'bold' },
  stakesList: { maxHeight: 350 },
  stakeCard: { backgroundColor: '#1a1a1a', padding: 16, borderRadius: 14, marginBottom: 12 },
  stakeAmount: { color: '#FFD700', fontSize: 20, fontWeight: 'bold' },
  liveRewardBox: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  liveRewardValue: { color: '#4CAF50', fontSize: 16, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
  liveIndicator: { backgroundColor: '#4CAF50', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, marginLeft: 10 },
  liveText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  lockTimer: { color: '#F44336', fontSize: 12, marginTop: 8 },
  unstakeBtn: { backgroundColor: '#F44336', padding: 10, borderRadius: 10, marginTop: 10, alignItems: 'center' },
  disabledBtn: { backgroundColor: '#666' },
  unstakeBtnText: { color: '#fff', fontWeight: 'bold' },
  historyList: { marginTop: 8 },
  txCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a1a1a', padding: 14, borderRadius: 12, marginBottom: 10 },
  txInfo: { flex: 1, marginLeft: 12 },
  txType: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  txNote: { color: '#888', fontSize: 11, marginTop: 2 },
  txAmount: { color: '#fff', fontWeight: 'bold' },
  emptyText: { color: '#666', textAlign: 'center', marginTop: 30 },
  adminContainer: { flex: 1, padding: 16 },
  adminHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  adminTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFD700' },
  adminCard: { backgroundColor: '#1a1a1a', padding: 16, borderRadius: 12, marginBottom: 12 },
  adminCardType: { color: '#FFD700', fontWeight: 'bold' },
  adminCardUser: { color: '#888', fontSize: 12, marginTop: 4 },
  adminActions: { flexDirection: 'row', marginTop: 12, gap: 12 },
  approveBtn: { flex: 1, backgroundColor: '#4CAF50', padding: 12, borderRadius: 8, alignItems: 'center' },
  approveBtnText: { color: '#fff', fontWeight: 'bold' },
  rejectBtn: { flex: 1, backgroundColor: '#F44336', padding: 12, borderRadius: 8, alignItems: 'center' },
  rejectBtnText: { color: '#fff', fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContainer: { flex: 1, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1a1a1a', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff' },
  modalBalance: { color: '#4CAF50', fontSize: 16, marginBottom: 12, textAlign: 'center' },
  minWithdraw: { color: '#F44336', fontSize: 14, marginBottom: 12, textAlign: 'center', fontWeight: 'bold' },
  currencyToggle: { flexDirection: 'row', marginBottom: 16, backgroundColor: '#0a0a0a', borderRadius: 12, padding: 4 },
  currencyBtn: { flex: 1, padding: 12, borderRadius: 10, alignItems: 'center' },
  currencyBtnActive: { backgroundColor: '#FFD700' },
  currencyBtnText: { color: '#fff', fontWeight: 'bold' },
  depositInfo: { backgroundColor: '#0a0a0a', padding: 16, borderRadius: 12, marginBottom: 12, alignItems: 'center' },
  depositLabel: { color: '#888', fontSize: 12, marginBottom: 8 },
  depositAddress: { color: '#FFD700', fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', textAlign: 'center' },
  networkWarning: { color: '#F44336', fontSize: 14, fontWeight: 'bold', marginTop: 8 },
  conversionHint: { color: '#4CAF50', fontSize: 12, marginBottom: 12, textAlign: 'center' },
  stakeWarning: { color: '#F44336', fontSize: 16, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 },
  pickerModal: { backgroundColor: '#1a1a1a', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '70%' },
  countryItem: { padding: 14, borderBottomWidth: 1, borderBottomColor: '#333' },
  countryText: { color: '#fff', fontSize: 16 },
});
