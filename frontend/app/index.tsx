import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
  Clipboard,
  Animated,
  Share,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as LocalAuthentication from 'expo-local-authentication';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const { width } = Dimensions.get('window');
const LOGO = require('../assets/logo.jpg');

// Types
interface User {
  id: string;
  phone: string;
  name: string;
  wallet_address: string;
  referral_code: string;
  usdt_balance: number;
  ltg_balance: number;
  total_referrals: number;
  last_spin_date: string | null;
  total_spin_earnings: number;
}

interface Stake {
  id: string;
  amount: number;
  pending_reward: number;
  total_earned: number;
  status: string;
  is_locked: boolean;
  days_remaining: number;
  seconds_remaining: number;
  lock_days: number;
  seconds_since_last_reward: number;
  daily_reward_rate: number;
}

interface Transaction {
  id: string;
  type: string;
  amount: number;
  currency: string;
  status: string;
  note?: string;
  created_at: string;
}

// Main App
export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [screen, setScreen] = useState<'lock' | 'login' | 'register' | 'home' | 'admin'>('lock');
  const [activeTab, setActiveTab] = useState<'home' | 'spin' | 'refer' | 'stake' | 'history'>('home');

  // Auth states
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [referralCode, setReferralCode] = useState('');

  // Data states
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [stakes, setStakes] = useState<Stake[]>([]);
  const [masterWallet, setMasterWallet] = useState('');
  const [canSpin, setCanSpin] = useState(true);
  const [spinReward, setSpinReward] = useState<number | null>(null);
  const [referralInfo, setReferralInfo] = useState<any>(null);
  const [depositCurrency, setDepositCurrency] = useState<'USDT' | 'BNB'>('USDT');

  // Live reward state
  const [liveRewards, setLiveRewards] = useState<{[key: string]: number}>({});
  const [lockTimers, setLockTimers] = useState<{[key: string]: number}>({});

  // Modal states
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [showSellModal, setShowSellModal] = useState(false);
  const [showStakeModal, setShowStakeModal] = useState(false);
  const [showSendModal, setShowSendModal] = useState(false);

  // Form states
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [sendToAddress, setSendToAddress] = useState('');

  // Admin states
  const [pendingTx, setPendingTx] = useState<any[]>([]);

  // Animation
  const spinAnim = useRef(new Animated.Value(0)).current;
  const [isSpinning, setIsSpinning] = useState(false);

  const LTG_RATE = 1000;
  const SPIN_REWARDS = [10, 25, 50, 100, 200, 500, 1000, 0, 5, 15];

  // Check biometric availability on mount
  useEffect(() => {
    checkBiometricAvailability();
  }, []);

  // Live reward counter - updates every second
  useEffect(() => {
    if (!user || stakes.length === 0) return;

    const interval = setInterval(() => {
      const newLiveRewards: {[key: string]: number} = {};
      const newLockTimers: {[key: string]: number} = {};

      stakes.forEach(stake => {
        if (stake.status === 'active') {
          // Calculate live reward based on seconds passed
          const secondsPerDay = 86400;
          const rewardPerSecond = (stake.amount * stake.daily_reward_rate) / secondsPerDay;
          
          // Get current live reward (add 1 second worth)
          const currentReward = liveRewards[stake.id] || stake.pending_reward;
          newLiveRewards[stake.id] = currentReward + rewardPerSecond;

          // Update lock timer
          const currentLockTime = lockTimers[stake.id] !== undefined ? lockTimers[stake.id] : stake.seconds_remaining;
          newLockTimers[stake.id] = Math.max(0, currentLockTime - 1);
        }
      });

      setLiveRewards(newLiveRewards);
      setLockTimers(newLockTimers);
    }, 1000);

    return () => clearInterval(interval);
  }, [user, stakes]);

  // Reset live rewards when stakes are fetched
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

  const checkBiometricAvailability = async () => {
    const compatible = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    setBiometricAvailable(compatible && enrolled);
    
    if (compatible && enrolled) {
      authenticateWithBiometric();
    } else {
      setIsAuthenticated(true);
      setScreen('login');
    }
  };

  const authenticateWithBiometric = async () => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock LTG Wallet',
        subtitle: 'Use fingerprint to access your wallet',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });

      if (result.success) {
        setIsAuthenticated(true);
        setScreen('login');
      } else {
        Alert.alert('Authentication Failed', 'Please try again');
      }
    } catch (error) {
      console.error('Biometric error:', error);
      setIsAuthenticated(true);
      setScreen('login');
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchMasterWallet();
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (user) {
      fetchTransactions();
      fetchStakes();
      fetchSpinStatus();
      fetchReferralInfo();
    }
  }, [user]);

  const fetchMasterWallet = async () => {
    try {
      const res = await fetch(`${API_URL}/api/master-wallet`);
      const data = await res.json();
      setMasterWallet(data.master_wallet);
    } catch (err) {
      console.error('Failed to fetch master wallet:', err);
    }
  };

  const fetchUserData = async (userId: string) => {
    try {
      const res = await fetch(`${API_URL}/api/user/${userId}`);
      const data = await res.json();
      setUser(data);
    } catch (err) {
      console.error('Failed to fetch user:', err);
    }
  };

  const fetchTransactions = async () => {
    if (!user) return;
    try {
      const res = await fetch(`${API_URL}/api/transactions/${user.id}`);
      const data = await res.json();
      setTransactions(data);
    } catch (err) {
      console.error('Failed to fetch transactions:', err);
    }
  };

  const fetchStakes = async () => {
    if (!user) return;
    try {
      const res = await fetch(`${API_URL}/api/stakes/${user.id}`);
      const data = await res.json();
      setStakes(data);
    } catch (err) {
      console.error('Failed to fetch stakes:', err);
    }
  };

  const fetchSpinStatus = async () => {
    if (!user) return;
    try {
      const res = await fetch(`${API_URL}/api/spin-status/${user.id}`);
      const data = await res.json();
      setCanSpin(data.can_spin);
    } catch (err) {
      console.error('Failed to fetch spin status:', err);
    }
  };

  const fetchReferralInfo = async () => {
    if (!user) return;
    try {
      const res = await fetch(`${API_URL}/api/referral-info/${user.id}`);
      const data = await res.json();
      setReferralInfo(data);
    } catch (err) {
      console.error('Failed to fetch referral info:', err);
    }
  };

  const handleRegister = async () => {
    if (!phone || !pin || !name) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }
    if (pin.length !== 6) {
      Alert.alert('Error', 'PIN must be exactly 6 digits');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin, name, referral_code: referralCode || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Registration failed');
      setUser(data);
      setScreen('home');
      if (referralCode) {
        Alert.alert('Welcome Bonus!', 'You received 1000 LTG signup bonus!');
      } else {
        Alert.alert('Success', 'Account created successfully!');
      }
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleLogin = async () => {
    if (!phone || !pin) {
      Alert.alert('Error', 'Please enter phone and PIN');
      return;
    }
    if (pin.length !== 6) {
      Alert.alert('Error', 'PIN must be 6 digits');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Login failed');
      setUser(data);
      setScreen('home');
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleSpin = async () => {
    if (!canSpin || isSpinning) return;
    
    setIsSpinning(true);
    setSpinReward(null);
    
    spinAnim.setValue(0);
    Animated.timing(spinAnim, {
      toValue: 10,
      duration: 3000,
      useNativeDriver: true,
    }).start();
    
    try {
      const res = await fetch(`${API_URL}/api/spin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id }),
      });
      const data = await res.json();
      
      setTimeout(() => {
        setIsSpinning(false);
        setSpinReward(data.reward);
        setCanSpin(false);
        fetchUserData(user!.id);
        fetchTransactions();
        
        if (data.reward > 0) {
          Alert.alert('Congratulations!', `You won ${data.reward} LTG!`);
        } else {
          Alert.alert('Better luck tomorrow!', 'Try again tomorrow.');
        }
      }, 3000);
    } catch (err: any) {
      setIsSpinning(false);
      Alert.alert('Error', err.message);
    }
  };

  const shareReferralCode = async () => {
    try {
      await Share.share({
        message: `Join LTG Lite Gold Token and get 1000 LTG FREE! Use my referral code: ${user?.referral_code}`,
      });
    } catch (error) {
      console.error(error);
    }
  };

  const handleDeposit = async () => {
    if (!amount || !txHash) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount), tx_hash: txHash, currency: depositCurrency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Deposit failed');
      Alert.alert('Success', `${depositCurrency} Deposit submitted!`);
      setShowDepositModal(false);
      setAmount('');
      setTxHash('');
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleWithdraw = async () => {
    if (!amount || !withdrawAddress) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }
    if (parseFloat(amount) < 5) {
      Alert.alert('Error', 'Minimum withdrawal is 5 USDT');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount), to_address: withdrawAddress }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Withdrawal failed');
      Alert.alert('Success', 'Withdrawal submitted!');
      setShowWithdrawModal(false);
      setAmount('');
      setWithdrawAddress('');
      fetchUserData(user!.id);
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleBuyLTG = async () => {
    if (!amount) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/buy-ltg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Buy failed');
      Alert.alert('Success', data.message);
      setShowBuyModal(false);
      setAmount('');
      fetchUserData(user!.id);
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleSellLTG = async () => {
    if (!amount) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/sell-ltg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Sell failed');
      Alert.alert('Success', data.message);
      setShowSellModal(false);
      setAmount('');
      fetchUserData(user!.id);
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleStake = async () => {
    if (!amount || parseFloat(amount) < 100) {
      Alert.alert('Error', 'Minimum stake is 100 LTG');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/stake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Stake failed');
      Alert.alert('Success', `Staked ${amount} LTG for 365 days!`);
      setShowStakeModal(false);
      setAmount('');
      fetchUserData(user!.id);
      fetchStakes();
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleUnstake = async (stakeId: string, isLocked: boolean, daysRemaining: number) => {
    if (isLocked) {
      Alert.alert('Locked!', `This stake is locked for ${Math.ceil(daysRemaining)} more days.`);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/unstake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, stake_id: stakeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Unstake failed');
      Alert.alert('Success', `Received ${data.total_returned.toFixed(2)} LTG`);
      fetchUserData(user!.id);
      fetchStakes();
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleSendLTG = async () => {
    if (!amount || !sendToAddress) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/send-ltg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from_user_id: user?.id, to_wallet_address: sendToAddress, amount: parseFloat(amount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Send failed');
      Alert.alert('Success', data.message);
      setShowSendModal(false);
      setAmount('');
      setSendToAddress('');
      fetchUserData(user!.id);
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const copyToClipboard = (text: string) => {
    Clipboard.setString(text);
    Alert.alert('Copied!', 'Copied to clipboard');
  };

  const logout = () => {
    setUser(null);
    setScreen('login');
    setPhone('');
    setPin('');
    setName('');
    setReferralCode('');
    setActiveTab('home');
  };

  const fetchPendingTransactions = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/pending-transactions`);
      const data = await res.json();
      setPendingTx(data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAdminApprove = async (txId: string, action: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transaction_id: txId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      Alert.alert('Success', data.message);
      fetchPendingTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  // Helper function to format time
  const formatLockTime = (seconds: number) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    if (days > 0) {
      return `${days}d ${hours}h ${mins}m ${secs}s`;
    }
    return `${hours}h ${mins}m ${secs}s`;
  };

  const totalStaked = stakes.filter(s => s.status === 'active').reduce((sum, s) => sum + s.amount, 0);
  const spinRotation = spinAnim.interpolate({
    inputRange: [0, 10],
    outputRange: ['0deg', '3600deg'],
  });

  // ============= LOCK SCREEN =============
  const renderLockScreen = () => (
    <View style={styles.lockContainer}>
      <View style={styles.lockContent}>
        <View style={styles.logoCircle}>
          <Ionicons name="diamond" size={60} color="#FFD700" />
        </View>
        <Text style={styles.logoText}>LTG</Text>
        <Text style={styles.logoSubtext}>Lite Gold Token</Text>
        
        <View style={styles.fingerprintBox}>
          <Ionicons name="finger-print" size={80} color="#FFD700" />
          <Text style={styles.fingerprintText}>Touch to Unlock</Text>
        </View>
        
        <TouchableOpacity style={styles.unlockBtn} onPress={authenticateWithBiometric}>
          <Ionicons name="lock-open" size={24} color="#000" />
          <Text style={styles.unlockBtnText}>Unlock with Fingerprint</Text>
        </TouchableOpacity>
        
        <TouchableOpacity style={styles.skipBtn} onPress={() => { setIsAuthenticated(true); setScreen('login'); }}>
          <Text style={styles.skipBtnText}>Skip (Use PIN)</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  // ============= AUTH SCREEN =============
  const renderAuth = () => (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.authContainer}>
        <View style={styles.logoContainer}>
          <View style={styles.logoCircle}>
            <Ionicons name="diamond" size={50} color="#FFD700" />
          </View>
          <Text style={styles.logoText}>LTG</Text>
          <Text style={styles.logoSubtext}>Lite Gold Token</Text>
        </View>

        <View style={styles.featuresRow}>
          <View style={styles.featureItem}>
            <Ionicons name="swap-horizontal" size={18} color="#4CAF50" />
            <Text style={styles.featureText}>1 USDT = 1000 LTG</Text>
          </View>
          <View style={styles.featureItem}>
            <Ionicons name="lock-closed" size={18} color="#F44336" />
            <Text style={styles.featureText}>365 Day Lock</Text>
          </View>
        </View>

        <View style={styles.formContainer}>
          <Text style={styles.formTitle}>{screen === 'login' ? 'Login' : 'Create Account'}</Text>

          {screen === 'register' && (
            <>
              <TextInput style={styles.input} placeholder="Full Name" placeholderTextColor="#666" value={name} onChangeText={setName} />
              <TextInput style={styles.input} placeholder="Referral Code (Optional)" placeholderTextColor="#666" value={referralCode} onChangeText={setReferralCode} autoCapitalize="characters" />
              {referralCode && <Text style={styles.bonusHint}>You'll get 1000 LTG bonus!</Text>}
            </>
          )}

          <TextInput style={styles.input} placeholder="Phone Number" placeholderTextColor="#666" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <TextInput style={styles.input} placeholder="6-Digit PIN" placeholderTextColor="#666" keyboardType="numeric" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />

          <TouchableOpacity style={styles.primaryBtn} onPress={screen === 'login' ? handleLogin : handleRegister} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>{screen === 'login' ? 'Login' : 'Register'}</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setScreen(screen === 'login' ? 'register' : 'login')}>
            <Text style={styles.secondaryBtnText}>{screen === 'login' ? "Don't have account? Register" : 'Already have account? Login'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.adminBtn} onPress={() => { setScreen('admin'); fetchPendingTransactions(); }}>
            <Ionicons name="settings" size={16} color="#FFD700" />
            <Text style={styles.adminBtnText}> Admin Panel</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );

  // ============= HOME SCREEN =============
  const renderHome = () => (
    <View style={styles.homeContent}>
      <View style={styles.balanceCard}>
        <View style={styles.balanceHeader}>
          <Text style={styles.welcomeText}>Welcome, {user?.name}</Text>
          <TouchableOpacity onPress={logout}>
            <Ionicons name="log-out-outline" size={24} color="#FFD700" />
          </TouchableOpacity>
        </View>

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
          <Text style={styles.walletLabel}>Your Wallet</Text>
          <View style={styles.walletRow}>
            <Text style={styles.walletAddress}>{user?.wallet_address}</Text>
            <Ionicons name="copy-outline" size={16} color="#FFD700" />
          </View>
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
          <Text style={styles.actionText}>Buy LTG</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowSellModal(true)}>
          <Ionicons name="cash" size={28} color="#FF9800" />
          <Text style={styles.actionText}>Sell LTG</Text>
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
          <View style={styles.stakingBannerInfo}>
            <Text style={styles.stakingBannerTitle}>Staked: {totalStaked.toFixed(0)} LTG</Text>
            <Text style={styles.stakingBannerValue}>365 Day Lock | 1% Daily</Text>
          </View>
        </View>
      )}
    </View>
  );

  // ============= SPIN SCREEN =============
  const renderSpin = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Lucky Spin</Text>
      <Text style={styles.tabSubtitle}>Spin daily to win free LTG!</Text>

      <View style={styles.spinContainer}>
        <Animated.View style={[styles.spinWheel, { transform: [{ rotate: spinRotation }] }]}>
          <View style={styles.spinInner}>
            {SPIN_REWARDS.map((reward, index) => (
              <View key={index} style={[styles.spinSlice, { transform: [{ rotate: `${index * 36}deg` }] }]}>
                <Text style={styles.spinSliceText}>{reward}</Text>
              </View>
            ))}
            <View style={styles.spinCenter}>
              <Ionicons name="diamond" size={30} color="#FFD700" />
            </View>
          </View>
        </Animated.View>

        <TouchableOpacity style={[styles.spinBtn, !canSpin && styles.spinBtnDisabled]} onPress={handleSpin} disabled={!canSpin || isSpinning}>
          {isSpinning ? <ActivityIndicator color="#000" /> : <Text style={styles.spinBtnText}>{canSpin ? 'SPIN NOW!' : 'Come Back Tomorrow'}</Text>}
        </TouchableOpacity>
      </View>

      <View style={styles.spinStats}>
        <View style={styles.spinStat}>
          <Ionicons name="gift" size={24} color="#FFD700" />
          <Text style={styles.spinStatValue}>{user?.total_spin_earnings || 0}</Text>
          <Text style={styles.spinStatLabel}>Total Won</Text>
        </View>
      </View>
    </View>
  );

  // ============= REFER SCREEN =============
  const renderRefer = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Refer & Earn</Text>
      <Text style={styles.tabSubtitle}>Invite friends, both get 1000 LTG!</Text>

      <View style={styles.referCard}>
        <Text style={styles.referCodeLabel}>Your Referral Code</Text>
        <Text style={styles.referCode}>{user?.referral_code}</Text>
        <View style={styles.referActions}>
          <TouchableOpacity style={styles.referCopyBtn} onPress={() => copyToClipboard(user?.referral_code || '')}>
            <Ionicons name="copy" size={18} color="#fff" />
            <Text style={styles.referCopyText}>Copy</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.referShareBtn} onPress={shareReferralCode}>
            <Ionicons name="share-social" size={18} color="#fff" />
            <Text style={styles.referShareText}>Share</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.referStats}>
        <View style={styles.referStat}>
          <Ionicons name="people" size={32} color="#2196F3" />
          <Text style={styles.referStatValue}>{referralInfo?.total_referrals || 0}</Text>
          <Text style={styles.referStatLabel}>Referrals</Text>
        </View>
        <View style={styles.referStat}>
          <Ionicons name="gift" size={32} color="#4CAF50" />
          <Text style={styles.referStatValue}>{referralInfo?.total_earned || 0}</Text>
          <Text style={styles.referStatLabel}>LTG Earned</Text>
        </View>
      </View>
    </View>
  );

  // ============= STAKE SCREEN =============
  const renderStake = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Stake LTG</Text>
      <Text style={styles.tabSubtitle}>1% daily reward | 365 day lock</Text>

      <View style={styles.stakeInfoCard}>
        <View style={styles.stakeInfoRow}>
          <View style={styles.stakeInfoItem}>
            <Text style={styles.stakeInfoValue}>1%</Text>
            <Text style={styles.stakeInfoLabel}>Daily</Text>
          </View>
          <View style={styles.stakeInfoItem}>
            <Text style={styles.stakeInfoValue}>365</Text>
            <Text style={styles.stakeInfoLabel}>Days Lock</Text>
          </View>
          <View style={styles.stakeInfoItem}>
            <Text style={styles.stakeInfoValue}>100</Text>
            <Text style={styles.stakeInfoLabel}>Min Stake</Text>
          </View>
        </View>
      </View>

      <TouchableOpacity style={styles.stakeBtn} onPress={() => setShowStakeModal(true)}>
        <Ionicons name="add-circle" size={24} color="#000" />
        <Text style={styles.stakeBtnText}>Stake LTG</Text>
      </TouchableOpacity>

      <Text style={styles.sectionTitle}>Active Stakes</Text>
      <ScrollView style={styles.stakesList}>
        {stakes.filter(s => s.status === 'active').length === 0 ? (
          <Text style={styles.emptyText}>No active stakes</Text>
        ) : (
          stakes.filter(s => s.status === 'active').map((stake) => {
            const currentReward = liveRewards[stake.id] || stake.pending_reward;
            const currentLockTime = lockTimers[stake.id] !== undefined ? lockTimers[stake.id] : stake.seconds_remaining;
            const isLocked = currentLockTime > 0;
            
            return (
              <View key={stake.id} style={styles.stakeCard}>
                <View style={styles.stakeCardHeader}>
                  <Text style={styles.stakeAmount}>{stake.amount} LTG</Text>
                  {isLocked ? (
                    <View style={styles.lockedBadge}>
                      <Ionicons name="lock-closed" size={12} color="#F44336" />
                      <Text style={styles.lockedBadgeText}>LOCKED</Text>
                    </View>
                  ) : (
                    <View style={styles.unlockedBadge}>
                      <Ionicons name="lock-open" size={12} color="#4CAF50" />
                      <Text style={styles.unlockedBadgeText}>UNLOCKED</Text>
                    </View>
                  )}
                </View>

                {/* Live Reward Counter */}
                <View style={styles.liveRewardBox}>
                  <Text style={styles.liveRewardLabel}>Earning Live</Text>
                  <Text style={styles.liveRewardValue}>+{currentReward.toFixed(8)} LTG</Text>
                  <View style={styles.liveIndicator}>
                    <View style={styles.liveIndicatorDot} />
                    <Text style={styles.liveIndicatorText}>LIVE</Text>
                  </View>
                </View>

                {/* Lock Timer */}
                {isLocked && (
                  <View style={styles.lockTimerBox}>
                    <Ionicons name="time" size={16} color="#F44336" />
                    <Text style={styles.lockTimerText}>Unlock in: {formatLockTime(currentLockTime)}</Text>
                  </View>
                )}

                <View style={styles.stakeStats}>
                  <View style={styles.stakeStat}>
                    <Text style={styles.stakeStatLabel}>Daily</Text>
                    <Text style={styles.stakeStatValue}>{(stake.amount * 0.01).toFixed(2)}</Text>
                  </View>
                  <View style={styles.stakeStat}>
                    <Text style={styles.stakeStatLabel}>Total Earned</Text>
                    <Text style={styles.stakeStatValue}>{stake.total_earned.toFixed(2)}</Text>
                  </View>
                </View>

                <TouchableOpacity 
                  style={[styles.unstakeBtn, isLocked && styles.unstakeBtnDisabled]} 
                  onPress={() => handleUnstake(stake.id, isLocked, currentLockTime / 86400)}
                >
                  <Ionicons name={isLocked ? "lock-closed" : "lock-open"} size={18} color="#fff" />
                  <Text style={styles.unstakeBtnText}>{isLocked ? `Locked (${Math.ceil(currentLockTime / 86400)}d)` : 'Unstake'}</Text>
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );

  // ============= HISTORY SCREEN =============
  const renderHistory = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>History</Text>
      <TouchableOpacity style={styles.refreshBtn} onPress={fetchTransactions}>
        <Ionicons name="refresh" size={20} color="#FFD700" />
      </TouchableOpacity>
      <ScrollView style={styles.historyList}>
        {transactions.length === 0 ? (
          <Text style={styles.emptyText}>No transactions yet</Text>
        ) : (
          transactions.map((tx) => (
            <View key={tx.id} style={styles.txCard}>
              <Ionicons
                name={['deposit', 'receive', 'buy', 'stake_reward', 'spin_reward', 'signup_bonus', 'referral_bonus', 'unstake'].includes(tx.type) ? 'arrow-down-circle' : 'arrow-up-circle'}
                size={24}
                color={['deposit', 'receive', 'buy', 'stake_reward', 'spin_reward', 'signup_bonus', 'referral_bonus', 'unstake'].includes(tx.type) ? '#4CAF50' : '#F44336'}
              />
              <View style={styles.txInfo}>
                <Text style={styles.txType}>{tx.type.replace('_', ' ').toUpperCase()}</Text>
                <Text style={styles.txNote}>{tx.note}</Text>
              </View>
              <View style={styles.txAmountBox}>
                <Text style={styles.txAmount}>
                  {['deposit', 'receive', 'buy', 'stake_reward', 'spin_reward', 'signup_bonus', 'referral_bonus', 'unstake'].includes(tx.type) ? '+' : '-'}
                  {tx.amount.toFixed(0)} {tx.currency}
                </Text>
                <Text style={[styles.txStatus, { color: tx.status === 'approved' ? '#4CAF50' : '#FF9800' }]}>{tx.status}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );

  // ============= ADMIN SCREEN =============
  const renderAdmin = () => (
    <View style={styles.adminContainer}>
      <View style={styles.adminHeader}>
        <TouchableOpacity onPress={() => setScreen('login')}>
          <Ionicons name="arrow-back" size={24} color="#FFD700" />
        </TouchableOpacity>
        <Text style={styles.adminTitle}>Admin Panel</Text>
        <TouchableOpacity onPress={fetchPendingTransactions}>
          <Ionicons name="refresh" size={24} color="#FFD700" />
        </TouchableOpacity>
      </View>
      <ScrollView>
        {pendingTx.length === 0 ? (
          <Text style={styles.emptyText}>No pending transactions</Text>
        ) : (
          pendingTx.map((tx) => (
            <View key={tx.id} style={styles.adminCard}>
              <Text style={styles.adminCardType}>{tx.type.toUpperCase()} - {tx.amount} {tx.currency}</Text>
              <Text style={styles.adminCardUser}>{tx.user_name} ({tx.user_phone})</Text>
              {tx.tx_hash && <Text style={styles.adminCardHash}>TX: {tx.tx_hash}</Text>}
              <View style={styles.adminActions}>
                <TouchableOpacity style={styles.approveBtn} onPress={() => handleAdminApprove(tx.id, 'approve')}>
                  <Text style={styles.approveBtnText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.rejectBtn} onPress={() => handleAdminApprove(tx.id, 'reject')}>
                  <Text style={styles.rejectBtnText}>Reject</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );

  // ============= MODALS =============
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

  // ============= MAIN RENDER =============
  if (screen === 'lock' && !isAuthenticated) {
    return <SafeAreaView style={styles.container}><StatusBar style="light" />{renderLockScreen()}</SafeAreaView>;
  }

  if (screen === 'login' || screen === 'register') {
    return <SafeAreaView style={styles.container}><StatusBar style="light" />{renderAuth()}</SafeAreaView>;
  }

  if (screen === 'admin') {
    return <SafeAreaView style={styles.container}><StatusBar style="light" />{renderAdmin()}</SafeAreaView>;
  }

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
        {[
          { key: 'home', icon: 'home', label: 'Home' },
          { key: 'spin', icon: 'sync', label: 'Spin' },
          { key: 'refer', icon: 'people', label: 'Refer' },
          { key: 'stake', icon: 'lock-closed', label: 'Stake' },
          { key: 'history', icon: 'time', label: 'History' },
        ].map((tab) => (
          <TouchableOpacity key={tab.key} style={styles.navItem} onPress={() => setActiveTab(tab.key as any)}>
            <Ionicons name={activeTab === tab.key ? tab.icon as any : `${tab.icon}-outline` as any} size={24} color={activeTab === tab.key ? '#FFD700' : '#888'} />
            <Text style={[styles.navText, activeTab === tab.key && styles.navTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Modals */}
      {renderModal(showDepositModal, () => setShowDepositModal(false), 'Deposit USDT', (
        <>
          <View style={styles.depositInfo}>
            <Text style={styles.depositLabel}>Send USDT (BEP20) to:</Text>
            <TouchableOpacity onPress={() => copyToClipboard(masterWallet)}>
              <Text style={styles.depositAddress}>{masterWallet}</Text>
            </TouchableOpacity>
            <Text style={styles.depositWarning}>BEP20 ONLY!</Text>
          </View>
          <TextInput style={styles.input} placeholder="Amount (USDT)" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          <TextInput style={styles.input} placeholder="Transaction Hash" placeholderTextColor="#666" value={txHash} onChangeText={setTxHash} />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleDeposit} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Submit</Text>}
          </TouchableOpacity>
        </>
      ))}

      {renderModal(showWithdrawModal, () => setShowWithdrawModal(false), 'Withdraw USDT', (
        <>
          <Text style={styles.modalBalance}>Balance: ${user?.usdt_balance.toFixed(2)}</Text>
          <TextInput style={styles.input} placeholder="Amount (USDT)" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          <TextInput style={styles.input} placeholder="Your BEP20 Address" placeholderTextColor="#666" value={withdrawAddress} onChangeText={setWithdrawAddress} />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleWithdraw} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Submit</Text>}
          </TouchableOpacity>
        </>
      ))}

      {renderModal(showBuyModal, () => setShowBuyModal(false), 'Buy LTG', (
        <>
          <Text style={styles.modalBalance}>1 USDT = 1000 LTG</Text>
          <TextInput style={styles.input} placeholder="LTG Amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          {amount && <Text style={styles.conversionHint}>Cost: {(parseFloat(amount || '0') / 1000).toFixed(4)} USDT</Text>}
          <TouchableOpacity style={styles.primaryBtn} onPress={handleBuyLTG} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Buy</Text>}
          </TouchableOpacity>
        </>
      ))}

      {renderModal(showSellModal, () => setShowSellModal(false), 'Sell LTG', (
        <>
          <Text style={styles.modalBalance}>Balance: {user?.ltg_balance.toFixed(0)} LTG</Text>
          <TextInput style={styles.input} placeholder="LTG Amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          {amount && <Text style={styles.conversionHint}>You'll get: {(parseFloat(amount || '0') / 1000).toFixed(4)} USDT</Text>}
          <TouchableOpacity style={styles.primaryBtn} onPress={handleSellLTG} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Sell</Text>}
          </TouchableOpacity>
        </>
      ))}

      {renderModal(showStakeModal, () => setShowStakeModal(false), 'Stake LTG (365 Days)', (
        <>
          <View style={styles.stakeWarning}>
            <Ionicons name="warning" size={24} color="#F44336" />
            <Text style={styles.stakeWarningText}>Your LTG will be locked for 365 days!</Text>
          </View>
          <Text style={styles.modalBalance}>1% Daily Reward | Min: 100 LTG</Text>
          <TextInput style={styles.input} placeholder="Amount (min 100)" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          {amount && parseFloat(amount) >= 100 && (
            <View style={styles.stakePreview}>
              <Text style={styles.stakePreviewText}>Daily: {(parseFloat(amount) * 0.01).toFixed(2)} LTG</Text>
              <Text style={styles.stakePreviewText}>365 Days: {(parseFloat(amount) * 0.01 * 365).toFixed(2)} LTG</Text>
            </View>
          )}
          <TouchableOpacity style={styles.primaryBtn} onPress={handleStake} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Stake for 365 Days</Text>}
          </TouchableOpacity>
        </>
      ))}

      {renderModal(showSendModal, () => setShowSendModal(false), 'Send LTG', (
        <>
          <Text style={styles.modalBalance}>Balance: {user?.ltg_balance.toFixed(0)} LTG</Text>
          <TextInput style={styles.input} placeholder="Recipient Address (LTG-...)" placeholderTextColor="#666" value={sendToAddress} onChangeText={setSendToAddress} />
          <TextInput style={styles.input} placeholder="Amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleSendLTG} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Send</Text>}
          </TouchableOpacity>
        </>
      ))}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0a' },
  lockContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  lockContent: { alignItems: 'center' },
  fingerprintBox: { marginTop: 40, alignItems: 'center' },
  fingerprintText: { color: '#888', fontSize: 16, marginTop: 16 },
  unlockBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFD700', paddingHorizontal: 32, paddingVertical: 16, borderRadius: 30, marginTop: 40 },
  unlockBtnText: { color: '#000', fontSize: 16, fontWeight: 'bold', marginLeft: 8 },
  skipBtn: { marginTop: 20 },
  skipBtnText: { color: '#666', fontSize: 14 },
  authContainer: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  logoContainer: { alignItems: 'center', marginBottom: 24 },
  logoCircle: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#1a1a1a', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#FFD700' },
  logoText: { fontSize: 36, fontWeight: 'bold', color: '#FFD700', marginTop: 12 },
  logoSubtext: { fontSize: 14, color: '#888', marginTop: 4 },
  featuresRow: { flexDirection: 'row', justifyContent: 'center', marginBottom: 24, gap: 20 },
  featureItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  featureText: { color: '#fff', fontSize: 12 },
  formContainer: { backgroundColor: '#1a1a1a', padding: 24, borderRadius: 16, borderWidth: 1, borderColor: '#333' },
  formTitle: { fontSize: 24, fontWeight: 'bold', color: '#fff', marginBottom: 24, textAlign: 'center' },
  input: { backgroundColor: '#0a0a0a', borderRadius: 12, padding: 16, fontSize: 16, color: '#fff', marginBottom: 16, borderWidth: 1, borderColor: '#333' },
  bonusHint: { color: '#4CAF50', fontSize: 12, marginTop: -12, marginBottom: 16, textAlign: 'center' },
  primaryBtn: { backgroundColor: '#FFD700', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 8 },
  primaryBtnText: { color: '#000', fontSize: 16, fontWeight: 'bold' },
  secondaryBtn: { padding: 16, alignItems: 'center' },
  secondaryBtnText: { color: '#FFD700', fontSize: 14 },
  adminBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', padding: 12 },
  adminBtnText: { color: '#FFD700', fontSize: 14 },
  mainContent: { flex: 1 },
  homeContent: { padding: 16 },
  balanceCard: { backgroundColor: '#1a1a1a', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: '#333' },
  balanceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  welcomeText: { fontSize: 18, color: '#fff', fontWeight: '600' },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  balanceItem: { alignItems: 'center', flex: 1 },
  balanceDivider: { width: 1, height: 50, backgroundColor: '#333' },
  balanceLabel: { fontSize: 12, color: '#888', marginBottom: 4 },
  balanceValue: { fontSize: 24, fontWeight: 'bold', color: '#4CAF50' },
  balanceValueGold: { fontSize: 24, fontWeight: 'bold', color: '#FFD700' },
  walletBox: { marginTop: 20, padding: 12, backgroundColor: '#0a0a0a', borderRadius: 12 },
  walletLabel: { fontSize: 12, color: '#888', marginBottom: 4 },
  walletRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  walletAddress: { fontSize: 14, color: '#FFD700', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 20 },
  actionBtn: { width: '31%', backgroundColor: '#1a1a1a', borderRadius: 16, padding: 16, alignItems: 'center', marginBottom: 12, borderWidth: 1, borderColor: '#333' },
  actionText: { color: '#fff', fontSize: 12, marginTop: 8 },
  stakingBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#2a1a1a', borderRadius: 12, padding: 16, marginTop: 12, borderWidth: 1, borderColor: '#4a2a2a' },
  stakingBannerInfo: { marginLeft: 12 },
  stakingBannerTitle: { color: '#FFD700', fontSize: 14, fontWeight: 'bold' },
  stakingBannerValue: { color: '#888', fontSize: 12 },
  bottomNav: { flexDirection: 'row', backgroundColor: '#1a1a1a', paddingVertical: 8, paddingBottom: Platform.OS === 'ios' ? 20 : 8, borderTopWidth: 1, borderTopColor: '#333' },
  navItem: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  navText: { fontSize: 10, color: '#888', marginTop: 4 },
  navTextActive: { color: '#FFD700' },
  tabContent: { padding: 16 },
  tabTitle: { fontSize: 24, fontWeight: 'bold', color: '#fff', marginBottom: 8 },
  tabSubtitle: { fontSize: 14, color: '#888', marginBottom: 24 },
  spinContainer: { alignItems: 'center', marginVertical: 20 },
  spinWheel: { width: 250, height: 250, borderRadius: 125, backgroundColor: '#1a1a1a', borderWidth: 4, borderColor: '#FFD700', justifyContent: 'center', alignItems: 'center' },
  spinInner: { width: '100%', height: '100%', position: 'relative' },
  spinSlice: { position: 'absolute', width: '100%', height: '100%', justifyContent: 'flex-start', alignItems: 'center', paddingTop: 20 },
  spinSliceText: { color: '#FFD700', fontSize: 14, fontWeight: 'bold' },
  spinCenter: { position: 'absolute', top: '50%', left: '50%', marginTop: -25, marginLeft: -25, width: 50, height: 50, borderRadius: 25, backgroundColor: '#0a0a0a', justifyContent: 'center', alignItems: 'center' },
  spinBtn: { marginTop: 30, backgroundColor: '#FFD700', paddingHorizontal: 40, paddingVertical: 16, borderRadius: 30 },
  spinBtnDisabled: { backgroundColor: '#666' },
  spinBtnText: { color: '#000', fontSize: 18, fontWeight: 'bold' },
  spinStats: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  spinStat: { alignItems: 'center', backgroundColor: '#1a1a1a', padding: 20, borderRadius: 16, minWidth: 120 },
  spinStatValue: { color: '#FFD700', fontSize: 24, fontWeight: 'bold', marginTop: 8 },
  spinStatLabel: { color: '#888', fontSize: 12, marginTop: 4 },
  referCard: { backgroundColor: '#1a1a1a', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: '#FFD700', alignItems: 'center' },
  referCodeLabel: { color: '#888', fontSize: 14 },
  referCode: { color: '#FFD700', fontSize: 36, fontWeight: 'bold', marginVertical: 12, letterSpacing: 4 },
  referActions: { flexDirection: 'row', gap: 12 },
  referCopyBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#333', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, gap: 6 },
  referCopyText: { color: '#fff', fontWeight: 'bold' },
  referShareBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#4CAF50', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, gap: 6 },
  referShareText: { color: '#fff', fontWeight: 'bold' },
  referStats: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 24 },
  referStat: { alignItems: 'center', backgroundColor: '#1a1a1a', padding: 20, borderRadius: 16, flex: 1, marginHorizontal: 8 },
  referStatValue: { color: '#FFD700', fontSize: 24, fontWeight: 'bold', marginTop: 8 },
  referStatLabel: { color: '#888', fontSize: 12, marginTop: 4 },
  stakeInfoCard: { backgroundColor: '#1a1a1a', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: '#FFD700', marginBottom: 20 },
  stakeInfoRow: { flexDirection: 'row', justifyContent: 'space-around' },
  stakeInfoItem: { alignItems: 'center' },
  stakeInfoValue: { fontSize: 24, fontWeight: 'bold', color: '#FFD700' },
  stakeInfoLabel: { fontSize: 12, color: '#888', marginTop: 4 },
  stakeBtn: { backgroundColor: '#FFD700', borderRadius: 12, padding: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 24 },
  stakeBtnText: { color: '#000', fontSize: 16, fontWeight: 'bold', marginLeft: 8 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff', marginBottom: 16 },
  stakesList: { maxHeight: 400 },
  stakeCard: { backgroundColor: '#1a1a1a', padding: 16, borderRadius: 16, marginBottom: 16, borderWidth: 1, borderColor: '#333' },
  stakeCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  stakeAmount: { color: '#FFD700', fontSize: 20, fontWeight: 'bold' },
  lockedBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#4a1a1a', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, gap: 4 },
  lockedBadgeText: { color: '#F44336', fontSize: 10, fontWeight: 'bold' },
  unlockedBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a4a1a', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, gap: 4 },
  unlockedBadgeText: { color: '#4CAF50', fontSize: 10, fontWeight: 'bold' },
  liveRewardBox: { backgroundColor: '#0a0a0a', borderRadius: 12, padding: 16, marginBottom: 12, alignItems: 'center' },
  liveRewardLabel: { color: '#888', fontSize: 12 },
  liveRewardValue: { color: '#4CAF50', fontSize: 24, fontWeight: 'bold', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', marginTop: 4 },
  liveIndicator: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  liveIndicatorDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#4CAF50', marginRight: 6 },
  liveIndicatorText: { color: '#4CAF50', fontSize: 10, fontWeight: 'bold' },
  lockTimerBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#2a1a1a', borderRadius: 8, padding: 10, marginBottom: 12, gap: 8 },
  lockTimerText: { color: '#F44336', fontSize: 14, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
  stakeStats: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 12 },
  stakeStat: { alignItems: 'center' },
  stakeStatLabel: { color: '#888', fontSize: 12 },
  stakeStatValue: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  unstakeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F44336', borderRadius: 10, padding: 12, gap: 8 },
  unstakeBtnDisabled: { backgroundColor: '#666' },
  unstakeBtnText: { color: '#fff', fontWeight: 'bold' },
  emptyText: { color: '#666', textAlign: 'center', marginTop: 40 },
  refreshBtn: { position: 'absolute', right: 16, top: 16 },
  historyList: { marginTop: 16 },
  txCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a1a1a', padding: 16, borderRadius: 12, marginBottom: 12 },
  txInfo: { flex: 1, marginLeft: 12 },
  txType: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  txNote: { color: '#888', fontSize: 12, marginTop: 2 },
  txAmountBox: { alignItems: 'flex-end' },
  txAmount: { color: '#fff', fontWeight: 'bold' },
  txStatus: { fontSize: 10, marginTop: 2 },
  adminContainer: { flex: 1, padding: 16 },
  adminHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  adminTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFD700' },
  adminCard: { backgroundColor: '#1a1a1a', padding: 16, borderRadius: 12, marginBottom: 12 },
  adminCardType: { color: '#FFD700', fontWeight: 'bold' },
  adminCardUser: { color: '#888', fontSize: 12, marginTop: 4 },
  adminCardHash: { color: '#666', fontSize: 10, marginTop: 4 },
  adminActions: { flexDirection: 'row', marginTop: 12, gap: 12 },
  approveBtn: { flex: 1, backgroundColor: '#4CAF50', padding: 12, borderRadius: 8, alignItems: 'center' },
  approveBtnText: { color: '#fff', fontWeight: 'bold' },
  rejectBtn: { flex: 1, backgroundColor: '#F44336', padding: 12, borderRadius: 8, alignItems: 'center' },
  rejectBtnText: { color: '#fff', fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContainer: { flex: 1, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1a1a1a', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff' },
  modalBalance: { color: '#4CAF50', fontSize: 16, marginBottom: 16, textAlign: 'center' },
  depositInfo: { backgroundColor: '#0a0a0a', padding: 16, borderRadius: 12, marginBottom: 16, alignItems: 'center' },
  depositLabel: { color: '#888', fontSize: 12, marginBottom: 8 },
  depositAddress: { color: '#FFD700', fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', textAlign: 'center' },
  depositWarning: { color: '#F44336', fontSize: 14, fontWeight: 'bold', marginTop: 8 },
  conversionHint: { color: '#4CAF50', fontSize: 12, marginTop: -8, marginBottom: 16, textAlign: 'center' },
  stakeWarning: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#2a1a1a', padding: 12, borderRadius: 12, marginBottom: 16, gap: 8 },
  stakeWarningText: { color: '#F44336', fontSize: 14, fontWeight: 'bold' },
  stakePreview: { backgroundColor: '#0a0a0a', padding: 12, borderRadius: 12, marginBottom: 16 },
  stakePreviewText: { color: '#4CAF50', fontSize: 14, textAlign: 'center' },
});
