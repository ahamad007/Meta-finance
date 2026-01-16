import React, { useState, useEffect } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const { width } = Dimensions.get('window');

// Types
interface User {
  id: string;
  phone: string;
  name: string;
  wallet_address: string;
  usdt_balance: number;
  ltg_balance: number;
}

interface Transaction {
  id: string;
  type: string;
  amount: number;
  currency: string;
  status: string;
  from_address?: string;
  to_address?: string;
  note?: string;
  created_at: string;
}

interface Stake {
  id: string;
  amount: number;
  daily_reward_rate: number;
  total_earned: number;
  pending_reward: number;
  status: string;
  created_at: string;
  last_reward_at: string;
}

// Main App
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [screen, setScreen] = useState<'login' | 'register' | 'home' | 'admin'>('login');
  const [activeTab, setActiveTab] = useState<'home' | 'send' | 'receive' | 'history' | 'stake'>('home');

  // Auth states
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');

  // Transaction states
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [masterWallet, setMasterWallet] = useState('');

  // Staking states
  const [stakes, setStakes] = useState<Stake[]>([]);
  const [showStakeModal, setShowStakeModal] = useState(false);

  // Modal states
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [showSellModal, setShowSellModal] = useState(false);

  // Form states
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [sendToAddress, setSendToAddress] = useState('');

  // Admin states
  const [pendingTx, setPendingTx] = useState<any[]>([]);

  const LTG_RATE = 1000; // 1 USDT = 1000 LTG

  useEffect(() => {
    fetchMasterWallet();
  }, []);

  useEffect(() => {
    if (user) {
      fetchTransactions();
      fetchStakes();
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

  const handleRegister = async () => {
    if (!phone || !pin || !name) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }
    if (pin.length < 4) {
      Alert.alert('Error', 'PIN must be at least 4 digits');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin, name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Registration failed');
      setUser(data);
      setScreen('home');
      Alert.alert('Success', 'Account created successfully!');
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

  const handleDeposit = async () => {
    if (!amount || !txHash) {
      Alert.alert('Error', 'Please enter amount and transaction hash');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: parseFloat(amount), tx_hash: txHash }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Deposit failed');
      Alert.alert('Success', 'Deposit request submitted. Waiting for admin approval.');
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
      Alert.alert('Error', 'Please enter amount and withdrawal address');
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
      Alert.alert('Success', 'Withdrawal request submitted. Admin will process it.');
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
    if (!amount) {
      Alert.alert('Error', 'Please enter LTG amount');
      return;
    }
    const ltgAmount = parseFloat(amount);
    const usdtNeeded = ltgAmount / LTG_RATE;
    if (usdtNeeded > (user?.usdt_balance || 0)) {
      Alert.alert('Error', `Insufficient USDT. You need ${usdtNeeded.toFixed(4)} USDT`);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/buy-ltg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: ltgAmount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Buy failed');
      Alert.alert('Success', `Bought ${ltgAmount} LTG for ${data.usdt_spent.toFixed(4)} USDT`);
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
    if (!amount) {
      Alert.alert('Error', 'Please enter LTG amount');
      return;
    }
    const ltgAmount = parseFloat(amount);
    if (ltgAmount > (user?.ltg_balance || 0)) {
      Alert.alert('Error', 'Insufficient LTG balance');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/sell-ltg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: ltgAmount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Sell failed');
      Alert.alert('Success', `Sold ${ltgAmount} LTG for ${data.usdt_received.toFixed(4)} USDT`);
      setShowSellModal(false);
      setAmount('');
      fetchUserData(user!.id);
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleSendLTG = async () => {
    if (!amount || !sendToAddress) {
      Alert.alert('Error', 'Please enter amount and wallet address');
      return;
    }
    const ltgAmount = parseFloat(amount);
    if (ltgAmount > (user?.ltg_balance || 0)) {
      Alert.alert('Error', 'Insufficient LTG balance');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/send-ltg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from_user_id: user?.id, to_wallet_address: sendToAddress, amount: ltgAmount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Send failed');
      Alert.alert('Success', `Sent ${ltgAmount} LTG to ${data.receiver_name}`);
      setAmount('');
      setSendToAddress('');
      fetchUserData(user!.id);
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  // Staking Functions
  const handleStake = async () => {
    if (!amount) {
      Alert.alert('Error', 'Please enter LTG amount to stake');
      return;
    }
    const ltgAmount = parseFloat(amount);
    if (ltgAmount < 100) {
      Alert.alert('Error', 'Minimum stake amount is 100 LTG');
      return;
    }
    if (ltgAmount > (user?.ltg_balance || 0)) {
      Alert.alert('Error', 'Insufficient LTG balance');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/stake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, amount: ltgAmount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Stake failed');
      Alert.alert('Success', `Staked ${ltgAmount} LTG! Daily reward: ${data.daily_reward.toFixed(2)} LTG`);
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

  const handleClaimReward = async (stakeId: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/claim-reward`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, stake_id: stakeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Claim failed');
      Alert.alert('Success', `Claimed ${data.reward.toFixed(2)} LTG reward!`);
      fetchUserData(user!.id);
      fetchStakes();
      fetchTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const handleUnstake = async (stakeId: string) => {
    Alert.alert(
      'Confirm Unstake',
      'Are you sure you want to unstake? You will receive your staked amount plus any pending rewards.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unstake',
          onPress: async () => {
            setLoading(true);
            try {
              const res = await fetch(`${API_URL}/api/unstake`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: user?.id, stake_id: stakeId }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.detail || 'Unstake failed');
              Alert.alert('Success', `Unstaked ${data.staked_amount} LTG + ${data.reward.toFixed(2)} LTG reward`);
              fetchUserData(user!.id);
              fetchStakes();
              fetchTransactions();
            } catch (err: any) {
              Alert.alert('Error', err.message);
            }
            setLoading(false);
          }
        }
      ]
    );
  };

  const fetchPendingTransactions = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/pending-transactions`);
      const data = await res.json();
      setPendingTx(data);
    } catch (err) {
      console.error('Failed to fetch pending:', err);
    }
  };

  const handleAdminApprove = async (txId: string, action: 'approve' | 'reject') => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transaction_id: txId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Action failed');
      Alert.alert('Success', data.message);
      fetchPendingTransactions();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
    setLoading(false);
  };

  const copyToClipboard = (text: string) => {
    Clipboard.setString(text);
    Alert.alert('Copied', 'Address copied to clipboard');
  };

  const logout = () => {
    setUser(null);
    setScreen('login');
    setPhone('');
    setPin('');
    setName('');
    setActiveTab('home');
  };

  // Calculate total staked
  const totalStaked = stakes.filter(s => s.status === 'active').reduce((sum, s) => sum + s.amount, 0);
  const totalPendingRewards = stakes.filter(s => s.status === 'active').reduce((sum, s) => sum + s.pending_reward, 0);

  // ============= AUTH SCREENS =============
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

        <View style={styles.rateBox}>
          <Text style={styles.rateText}>1 USDT = 1000 LTG</Text>
          <Text style={styles.rateSubtext}>Stable Price | 1% Daily Staking</Text>
        </View>

        <View style={styles.formContainer}>
          <Text style={styles.formTitle}>{screen === 'login' ? 'Login' : 'Create Account'}</Text>

          {screen === 'register' && (
            <TextInput
              style={styles.input}
              placeholder="Full Name"
              placeholderTextColor="#666"
              value={name}
              onChangeText={setName}
            />
          )}

          <TextInput
            style={styles.input}
            placeholder="Phone Number"
            placeholderTextColor="#666"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />

          <TextInput
            style={styles.input}
            placeholder="4-Digit PIN"
            placeholderTextColor="#666"
            keyboardType="numeric"
            secureTextEntry
            maxLength={6}
            value={pin}
            onChangeText={setPin}
          />

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={screen === 'login' ? handleLogin : handleRegister}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#000" />
            ) : (
              <Text style={styles.primaryBtnText}>{screen === 'login' ? 'Login' : 'Register'}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => setScreen(screen === 'login' ? 'register' : 'login')}
          >
            <Text style={styles.secondaryBtnText}>
              {screen === 'login' ? "Don't have account? Register" : 'Already have account? Login'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.adminBtn}
            onPress={() => {
              setScreen('admin');
              fetchPendingTransactions();
            }}
          >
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
            <Text style={styles.balanceLabel}>USDT Balance</Text>
            <Text style={styles.balanceValue}>${user?.usdt_balance.toFixed(2)}</Text>
          </View>
          <View style={styles.balanceDivider} />
          <View style={styles.balanceItem}>
            <Text style={styles.balanceLabel}>LTG Balance</Text>
            <Text style={styles.balanceValueGold}>{user?.ltg_balance.toFixed(0)} LTG</Text>
          </View>
        </View>

        <View style={styles.walletBox}>
          <Text style={styles.walletLabel}>Your Wallet Address</Text>
          <TouchableOpacity onPress={() => copyToClipboard(user?.wallet_address || '')}>
            <Text style={styles.walletAddress}>{user?.wallet_address}</Text>
            <Ionicons name="copy-outline" size={16} color="#888" style={styles.copyIcon} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Staking Summary Card */}
      {totalStaked > 0 && (
        <View style={styles.stakingCard}>
          <View style={styles.stakingHeader}>
            <Ionicons name="trending-up" size={24} color="#4CAF50" />
            <Text style={styles.stakingTitle}>Active Staking</Text>
          </View>
          <View style={styles.stakingInfo}>
            <View>
              <Text style={styles.stakingLabel}>Total Staked</Text>
              <Text style={styles.stakingValue}>{totalStaked.toFixed(0)} LTG</Text>
            </View>
            <View>
              <Text style={styles.stakingLabel}>Pending Rewards</Text>
              <Text style={styles.stakingValueGreen}>+{totalPendingRewards.toFixed(2)} LTG</Text>
            </View>
          </View>
        </View>
      )}

      <View style={styles.actionsGrid}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowDepositModal(true)}>
          <View style={styles.actionIconBg}>
            <Ionicons name="arrow-down-circle" size={28} color="#4CAF50" />
          </View>
          <Text style={styles.actionText}>Deposit</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowWithdrawModal(true)}>
          <View style={styles.actionIconBg}>
            <Ionicons name="arrow-up-circle" size={28} color="#F44336" />
          </View>
          <Text style={styles.actionText}>Withdraw</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowBuyModal(true)}>
          <View style={styles.actionIconBg}>
            <Ionicons name="cart" size={28} color="#2196F3" />
          </View>
          <Text style={styles.actionText}>Buy LTG</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowSellModal(true)}>
          <View style={styles.actionIconBg}>
            <Ionicons name="cash" size={28} color="#FF9800" />
          </View>
          <Text style={styles.actionText}>Sell LTG</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.infoCard}>
        <Ionicons name="information-circle" size={20} color="#FFD700" />
        <Text style={styles.infoText}>Rate: 1 USDT = 1000 LTG (Stable)</Text>
      </View>
    </View>
  );

  // ============= SEND SCREEN =============
  const renderSend = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Send LTG</Text>
      <Text style={styles.tabSubtitle}>Transfer LTG to another user</Text>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Recipient Wallet Address</Text>
        <TextInput
          style={styles.input}
          placeholder="LTG-XXXXXXXX"
          placeholderTextColor="#666"
          value={sendToAddress}
          onChangeText={setSendToAddress}
        />
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Amount (LTG)</Text>
        <TextInput
          style={styles.input}
          placeholder="Enter LTG amount"
          placeholderTextColor="#666"
          keyboardType="numeric"
          value={amount}
          onChangeText={setAmount}
        />
        <Text style={styles.balanceHint}>Available: {user?.ltg_balance.toFixed(0)} LTG</Text>
      </View>

      <TouchableOpacity style={styles.primaryBtn} onPress={handleSendLTG} disabled={loading}>
        {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Send LTG</Text>}
      </TouchableOpacity>
    </View>
  );

  // ============= RECEIVE SCREEN =============
  const renderReceive = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Receive LTG</Text>
      <Text style={styles.tabSubtitle}>Share your wallet address</Text>

      <View style={styles.qrContainer}>
        <View style={styles.qrPlaceholder}>
          <Ionicons name="qr-code" size={120} color="#FFD700" />
        </View>
      </View>

      <View style={styles.addressBox}>
        <Text style={styles.addressLabel}>Your Wallet Address</Text>
        <TouchableOpacity onPress={() => copyToClipboard(user?.wallet_address || '')} style={styles.addressRow}>
          <Text style={styles.addressText}>{user?.wallet_address}</Text>
          <Ionicons name="copy" size={20} color="#FFD700" />
        </TouchableOpacity>
      </View>

      <Text style={styles.receiveNote}>Share this address to receive LTG from other users</Text>
    </View>
  );

  // ============= STAKE SCREEN =============
  const renderStake = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Stake LTG</Text>
      <Text style={styles.tabSubtitle}>Earn 1% daily on your staked tokens</Text>

      {/* Staking Info Card */}
      <View style={styles.stakeInfoCard}>
        <View style={styles.stakeInfoRow}>
          <View style={styles.stakeInfoItem}>
            <Ionicons name="trending-up" size={32} color="#4CAF50" />
            <Text style={styles.stakeInfoValue}>1%</Text>
            <Text style={styles.stakeInfoLabel}>Daily Reward</Text>
          </View>
          <View style={styles.stakeInfoItem}>
            <Ionicons name="lock-closed" size={32} color="#FFD700" />
            <Text style={styles.stakeInfoValue}>100</Text>
            <Text style={styles.stakeInfoLabel}>Min Stake</Text>
          </View>
          <View style={styles.stakeInfoItem}>
            <Ionicons name="flash" size={32} color="#2196F3" />
            <Text style={styles.stakeInfoValue}>Instant</Text>
            <Text style={styles.stakeInfoLabel}>Unstake</Text>
          </View>
        </View>
      </View>

      {/* Stake Button */}
      <TouchableOpacity style={styles.stakeBtn} onPress={() => setShowStakeModal(true)}>
        <Ionicons name="add-circle" size={24} color="#000" />
        <Text style={styles.stakeBtnText}>Stake LTG</Text>
      </TouchableOpacity>

      <Text style={styles.sectionTitle}>Your Active Stakes</Text>

      <ScrollView style={styles.stakesList} showsVerticalScrollIndicator={false}>
        {stakes.filter(s => s.status === 'active').length === 0 ? (
          <Text style={styles.emptyText}>No active stakes. Start staking to earn 1% daily!</Text>
        ) : (
          stakes.filter(s => s.status === 'active').map((stake) => (
            <View key={stake.id} style={styles.stakeCard}>
              <View style={styles.stakeCardHeader}>
                <Text style={styles.stakeAmount}>{stake.amount.toFixed(0)} LTG</Text>
                <View style={styles.stakeBadge}>
                  <Text style={styles.stakeBadgeText}>ACTIVE</Text>
                </View>
              </View>

              <View style={styles.stakeDetails}>
                <View style={styles.stakeDetail}>
                  <Text style={styles.stakeDetailLabel}>Daily Reward</Text>
                  <Text style={styles.stakeDetailValue}>{(stake.amount * 0.01).toFixed(2)} LTG</Text>
                </View>
                <View style={styles.stakeDetail}>
                  <Text style={styles.stakeDetailLabel}>Total Earned</Text>
                  <Text style={styles.stakeDetailValue}>{stake.total_earned.toFixed(2)} LTG</Text>
                </View>
                <View style={styles.stakeDetail}>
                  <Text style={styles.stakeDetailLabel}>Pending Reward</Text>
                  <Text style={styles.stakeDetailValueGreen}>+{stake.pending_reward.toFixed(2)} LTG</Text>
                </View>
              </View>

              <View style={styles.stakeActions}>
                <TouchableOpacity 
                  style={styles.claimBtn} 
                  onPress={() => handleClaimReward(stake.id)}
                  disabled={loading || stake.pending_reward < 0.01}
                >
                  <Ionicons name="gift" size={18} color="#fff" />
                  <Text style={styles.claimBtnText}>Claim</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.unstakeBtn} 
                  onPress={() => handleUnstake(stake.id)}
                  disabled={loading}
                >
                  <Ionicons name="lock-open" size={18} color="#fff" />
                  <Text style={styles.unstakeBtnText}>Unstake</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );

  // ============= HISTORY SCREEN =============
  const renderHistory = () => (
    <View style={styles.tabContent}>
      <Text style={styles.tabTitle}>Transaction History</Text>
      <TouchableOpacity style={styles.refreshBtn} onPress={fetchTransactions}>
        <Ionicons name="refresh" size={20} color="#FFD700" />
      </TouchableOpacity>

      <ScrollView style={styles.historyList} showsVerticalScrollIndicator={false}>
        {transactions.length === 0 ? (
          <Text style={styles.emptyText}>No transactions yet</Text>
        ) : (
          transactions.map((tx) => (
            <View key={tx.id} style={styles.txCard}>
              <View style={styles.txIcon}>
                <Ionicons
                  name={
                    tx.type === 'deposit' || tx.type === 'receive' || tx.type === 'buy' || tx.type === 'stake_reward'
                      ? 'arrow-down-circle'
                      : tx.type === 'stake'
                      ? 'lock-closed'
                      : tx.type === 'unstake'
                      ? 'lock-open'
                      : 'arrow-up-circle'
                  }
                  size={24}
                  color={
                    tx.type === 'deposit' || tx.type === 'receive' || tx.type === 'buy' || tx.type === 'stake_reward' || tx.type === 'unstake'
                      ? '#4CAF50'
                      : tx.type === 'stake'
                      ? '#FFD700'
                      : '#F44336'
                  }
                />
              </View>
              <View style={styles.txInfo}>
                <Text style={styles.txType}>{tx.type.toUpperCase().replace('_', ' ')}</Text>
                <Text style={styles.txNote}>{tx.note}</Text>
                <Text style={styles.txDate}>{new Date(tx.created_at).toLocaleDateString()}</Text>
              </View>
              <View style={styles.txAmount}>
                <Text style={styles.txAmountText}>
                  {tx.type === 'deposit' || tx.type === 'receive' || tx.type === 'buy' || tx.type === 'stake_reward' || tx.type === 'unstake' ? '+' : '-'}
                  {tx.amount.toFixed(2)} {tx.currency}
                </Text>
                <Text style={[styles.txStatus, { color: tx.status === 'approved' ? '#4CAF50' : tx.status === 'pending' ? '#FF9800' : '#F44336' }]}>
                  {tx.status}
                </Text>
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

      <Text style={styles.adminSubtitle}>Pending Transactions</Text>

      <ScrollView style={styles.adminList} showsVerticalScrollIndicator={false}>
        {pendingTx.length === 0 ? (
          <Text style={styles.emptyText}>No pending transactions</Text>
        ) : (
          pendingTx.map((tx) => (
            <View key={tx.id} style={styles.adminCard}>
              <View style={styles.adminCardHeader}>
                <Text style={styles.adminCardType}>{tx.type.toUpperCase()}</Text>
                <Text style={styles.adminCardAmount}>{tx.amount} {tx.currency}</Text>
              </View>
              <Text style={styles.adminCardUser}>User: {tx.user_name} ({tx.user_phone})</Text>
              {tx.tx_hash && <Text style={styles.adminCardHash}>TxHash: {tx.tx_hash}</Text>}
              {tx.to_address && <Text style={styles.adminCardAddress}>To: {tx.to_address}</Text>}
              <View style={styles.adminActions}>
                <TouchableOpacity
                  style={styles.approveBtn}
                  onPress={() => handleAdminApprove(tx.id, 'approve')}
                  disabled={loading}
                >
                  <Text style={styles.approveBtnText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.rejectBtn}
                  onPress={() => handleAdminApprove(tx.id, 'reject')}
                  disabled={loading}
                >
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
              <TouchableOpacity onPress={onClose}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            {content}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );

  // ============= MAIN RENDER =============
  if (screen === 'login' || screen === 'register') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        {renderAuth()}
      </SafeAreaView>
    );
  }

  if (screen === 'admin') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        {renderAdmin()}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>
        {activeTab === 'home' && renderHome()}
        {activeTab === 'send' && renderSend()}
        {activeTab === 'receive' && renderReceive()}
        {activeTab === 'stake' && renderStake()}
        {activeTab === 'history' && renderHistory()}
      </ScrollView>

      {/* Bottom Navigation */}
      <View style={styles.bottomNav}>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('home')}>
          <Ionicons name={activeTab === 'home' ? 'home' : 'home-outline'} size={24} color={activeTab === 'home' ? '#FFD700' : '#888'} />
          <Text style={[styles.navText, activeTab === 'home' && styles.navTextActive]}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('send')}>
          <Ionicons name={activeTab === 'send' ? 'send' : 'send-outline'} size={24} color={activeTab === 'send' ? '#FFD700' : '#888'} />
          <Text style={[styles.navText, activeTab === 'send' && styles.navTextActive]}>Send</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('receive')}>
          <Ionicons name={activeTab === 'receive' ? 'download' : 'download-outline'} size={24} color={activeTab === 'receive' ? '#FFD700' : '#888'} />
          <Text style={[styles.navText, activeTab === 'receive' && styles.navTextActive]}>Receive</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('stake')}>
          <Ionicons name={activeTab === 'stake' ? 'trending-up' : 'trending-up-outline'} size={24} color={activeTab === 'stake' ? '#FFD700' : '#888'} />
          <Text style={[styles.navText, activeTab === 'stake' && styles.navTextActive]}>Stake</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setActiveTab('history')}>
          <Ionicons name={activeTab === 'history' ? 'time' : 'time-outline'} size={24} color={activeTab === 'history' ? '#FFD700' : '#888'} />
          <Text style={[styles.navText, activeTab === 'history' && styles.navTextActive]}>History</Text>
        </TouchableOpacity>
      </View>

      {/* Deposit Modal */}
      {renderModal(showDepositModal, () => setShowDepositModal(false), 'Deposit USDT', (
        <>
          <View style={styles.depositInfo}>
            <Text style={styles.depositLabel}>Send USDT to:</Text>
            <TouchableOpacity onPress={() => copyToClipboard(masterWallet)}>
              <Text style={styles.depositAddress}>{masterWallet}</Text>
              <Text style={styles.copyHint}>Tap to copy</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Amount (USDT)</Text>
            <TextInput style={styles.input} placeholder="Enter amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          </View>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Transaction Hash</Text>
            <TextInput style={styles.input} placeholder="Enter tx hash" placeholderTextColor="#666" value={txHash} onChangeText={setTxHash} />
          </View>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleDeposit} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Submit Deposit</Text>}
          </TouchableOpacity>
        </>
      ))}

      {/* Withdraw Modal */}
      {renderModal(showWithdrawModal, () => setShowWithdrawModal(false), 'Withdraw USDT', (
        <>
          <Text style={styles.modalBalance}>Available: ${user?.usdt_balance.toFixed(2)} USDT</Text>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Amount (USDT)</Text>
            <TextInput style={styles.input} placeholder="Enter amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          </View>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Your External Wallet Address</Text>
            <TextInput style={styles.input} placeholder="Enter your wallet address" placeholderTextColor="#666" value={withdrawAddress} onChangeText={setWithdrawAddress} />
          </View>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleWithdraw} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Request Withdrawal</Text>}
          </TouchableOpacity>
        </>
      ))}

      {/* Buy LTG Modal */}
      {renderModal(showBuyModal, () => setShowBuyModal(false), 'Buy LTG', (
        <>
          <View style={styles.tradeInfo}>
            <Text style={styles.tradeInfoText}>Rate: 1 USDT = 1000 LTG</Text>
            <Text style={styles.tradeInfoBalance}>USDT Balance: ${user?.usdt_balance.toFixed(2)}</Text>
          </View>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>LTG Amount</Text>
            <TextInput style={styles.input} placeholder="Enter LTG amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
            {amount && <Text style={styles.conversionHint}>Cost: {(parseFloat(amount || '0') / LTG_RATE).toFixed(4)} USDT</Text>}
          </View>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleBuyLTG} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Buy LTG</Text>}
          </TouchableOpacity>
        </>
      ))}

      {/* Sell LTG Modal */}
      {renderModal(showSellModal, () => setShowSellModal(false), 'Sell LTG', (
        <>
          <View style={styles.tradeInfo}>
            <Text style={styles.tradeInfoText}>Rate: 1000 LTG = 1 USDT</Text>
            <Text style={styles.tradeInfoBalance}>LTG Balance: {user?.ltg_balance.toFixed(0)} LTG</Text>
          </View>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>LTG Amount</Text>
            <TextInput style={styles.input} placeholder="Enter LTG amount" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
            {amount && <Text style={styles.conversionHint}>You'll receive: {(parseFloat(amount || '0') / LTG_RATE).toFixed(4)} USDT</Text>}
          </View>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleSellLTG} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Sell LTG</Text>}
          </TouchableOpacity>
        </>
      ))}

      {/* Stake Modal */}
      {renderModal(showStakeModal, () => setShowStakeModal(false), 'Stake LTG', (
        <>
          <View style={styles.stakeModalInfo}>
            <Ionicons name="trending-up" size={40} color="#4CAF50" />
            <Text style={styles.stakeModalRate}>1% Daily Reward</Text>
            <Text style={styles.stakeModalDesc}>Stake your LTG tokens and earn passive income</Text>
          </View>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Stake Amount (LTG)</Text>
            <TextInput style={styles.input} placeholder="Min: 100 LTG" placeholderTextColor="#666" keyboardType="numeric" value={amount} onChangeText={setAmount} />
            <Text style={styles.balanceHint}>Available: {user?.ltg_balance.toFixed(0)} LTG</Text>
            {amount && parseFloat(amount) >= 100 && (
              <Text style={styles.rewardHint}>Daily Reward: {(parseFloat(amount) * 0.01).toFixed(2)} LTG</Text>
            )}
          </View>
          <TouchableOpacity style={styles.stakeSubmitBtn} onPress={handleStake} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>Stake Now</Text>}
          </TouchableOpacity>
        </>
      ))}
    </SafeAreaView>
  );
}

// ============= STYLES =============
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  authContainer: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },
  logoCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFD700',
  },
  logoText: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#FFD700',
    marginTop: 12,
  },
  logoSubtext: {
    fontSize: 14,
    color: '#888',
    marginTop: 4,
  },
  rateBox: {
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#333',
  },
  rateText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  rateSubtext: {
    fontSize: 12,
    color: '#888',
    marginTop: 4,
  },
  formContainer: {
    backgroundColor: '#1a1a1a',
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  formTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 24,
    textAlign: 'center',
  },
  input: {
    backgroundColor: '#0a0a0a',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#fff',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  primaryBtn: {
    backgroundColor: '#FFD700',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
  },
  secondaryBtn: {
    padding: 16,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#FFD700',
    fontSize: 14,
  },
  adminBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
    marginTop: 8,
  },
  adminBtnText: {
    color: '#FFD700',
    fontSize: 14,
  },
  mainContent: {
    flex: 1,
  },
  homeContent: {
    padding: 16,
  },
  balanceCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#333',
  },
  balanceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  welcomeText: {
    fontSize: 18,
    color: '#fff',
    fontWeight: '600',
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  balanceItem: {
    alignItems: 'center',
    flex: 1,
  },
  balanceDivider: {
    width: 1,
    height: 50,
    backgroundColor: '#333',
  },
  balanceLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 4,
  },
  balanceValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  balanceValueGold: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  walletBox: {
    marginTop: 20,
    padding: 12,
    backgroundColor: '#0a0a0a',
    borderRadius: 12,
  },
  walletLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 4,
  },
  walletAddress: {
    fontSize: 14,
    color: '#FFD700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  copyIcon: {
    position: 'absolute',
    right: 0,
    top: 0,
  },
  stakingCard: {
    backgroundColor: '#1a2a1a',
    borderRadius: 16,
    padding: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#2a4a2a',
  },
  stakingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  stakingTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#4CAF50',
    marginLeft: 8,
  },
  stakingInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  stakingLabel: {
    fontSize: 12,
    color: '#888',
  },
  stakingValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  stakingValueGreen: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  actionBtn: {
    width: '48%',
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  actionIconBg: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#0a0a0a',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  actionText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#333',
  },
  infoText: {
    color: '#FFD700',
    fontSize: 14,
    marginLeft: 8,
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    paddingVertical: 8,
    paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
  },
  navText: {
    fontSize: 10,
    color: '#888',
    marginTop: 4,
  },
  navTextActive: {
    color: '#FFD700',
  },
  tabContent: {
    padding: 16,
  },
  tabTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
  },
  tabSubtitle: {
    fontSize: 14,
    color: '#888',
    marginBottom: 24,
  },
  inputContainer: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    color: '#888',
    marginBottom: 8,
  },
  balanceHint: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  rewardHint: {
    fontSize: 12,
    color: '#4CAF50',
    marginTop: 4,
  },
  qrContainer: {
    alignItems: 'center',
    marginVertical: 24,
  },
  qrPlaceholder: {
    width: 180,
    height: 180,
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#333',
  },
  addressBox: {
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  addressLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 8,
  },
  addressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  addressText: {
    fontSize: 16,
    color: '#FFD700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  receiveNote: {
    textAlign: 'center',
    color: '#666',
    fontSize: 12,
    marginTop: 16,
  },
  historyList: {
    marginTop: 16,
  },
  refreshBtn: {
    position: 'absolute',
    right: 16,
    top: 16,
  },
  emptyText: {
    textAlign: 'center',
    color: '#666',
    fontSize: 16,
    marginTop: 40,
  },
  txCard: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  txIcon: {
    marginRight: 12,
  },
  txInfo: {
    flex: 1,
  },
  txType: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
  },
  txNote: {
    fontSize: 12,
    color: '#888',
    marginTop: 4,
  },
  txDate: {
    fontSize: 10,
    color: '#666',
    marginTop: 4,
  },
  txAmount: {
    alignItems: 'flex-end',
  },
  txAmountText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
  },
  txStatus: {
    fontSize: 10,
    marginTop: 4,
    textTransform: 'uppercase',
  },
  // Staking Styles
  stakeInfoCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  stakeInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  stakeInfoItem: {
    alignItems: 'center',
  },
  stakeInfoValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFD700',
    marginTop: 8,
  },
  stakeInfoLabel: {
    fontSize: 12,
    color: '#888',
    marginTop: 4,
  },
  stakeBtn: {
    backgroundColor: '#FFD700',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  stakeBtnText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 16,
  },
  stakesList: {
    maxHeight: 400,
  },
  stakeCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  stakeCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  stakeAmount: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  stakeBadge: {
    backgroundColor: '#2a4a2a',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stakeBadgeText: {
    color: '#4CAF50',
    fontSize: 12,
    fontWeight: 'bold',
  },
  stakeDetails: {
    marginBottom: 12,
  },
  stakeDetail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  stakeDetailLabel: {
    color: '#888',
    fontSize: 14,
  },
  stakeDetailValue: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  stakeDetailValueGreen: {
    color: '#4CAF50',
    fontSize: 14,
    fontWeight: 'bold',
  },
  stakeActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  claimBtn: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#4CAF50',
    borderRadius: 10,
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  claimBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    marginLeft: 6,
  },
  unstakeBtn: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#F44336',
    borderRadius: 10,
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  unstakeBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    marginLeft: 6,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1a1a1a',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  modalBalance: {
    fontSize: 16,
    color: '#4CAF50',
    marginBottom: 16,
    textAlign: 'center',
  },
  depositInfo: {
    backgroundColor: '#0a0a0a',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    alignItems: 'center',
  },
  depositLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 8,
  },
  depositAddress: {
    fontSize: 14,
    color: '#FFD700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    textAlign: 'center',
  },
  copyHint: {
    fontSize: 10,
    color: '#666',
    marginTop: 4,
    textAlign: 'center',
  },
  tradeInfo: {
    backgroundColor: '#0a0a0a',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    alignItems: 'center',
  },
  tradeInfoText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  tradeInfoBalance: {
    fontSize: 14,
    color: '#888',
    marginTop: 8,
  },
  conversionHint: {
    fontSize: 12,
    color: '#4CAF50',
    marginTop: 8,
  },
  stakeModalInfo: {
    alignItems: 'center',
    marginBottom: 24,
  },
  stakeModalRate: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#4CAF50',
    marginTop: 12,
  },
  stakeModalDesc: {
    fontSize: 14,
    color: '#888',
    marginTop: 4,
    textAlign: 'center',
  },
  stakeSubmitBtn: {
    backgroundColor: '#4CAF50',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  // Admin Styles
  adminContainer: {
    flex: 1,
    padding: 16,
  },
  adminHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  adminTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  adminSubtitle: {
    fontSize: 16,
    color: '#888',
    marginBottom: 16,
  },
  adminList: {
    flex: 1,
  },
  adminCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  adminCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  adminCardType: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  adminCardAmount: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
  },
  adminCardUser: {
    fontSize: 12,
    color: '#888',
    marginBottom: 4,
  },
  adminCardHash: {
    fontSize: 10,
    color: '#666',
    marginBottom: 4,
  },
  adminCardAddress: {
    fontSize: 10,
    color: '#666',
    marginBottom: 8,
  },
  adminActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  approveBtn: {
    flex: 1,
    backgroundColor: '#4CAF50',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    marginRight: 8,
  },
  approveBtnText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  rejectBtn: {
    flex: 1,
    backgroundColor: '#F44336',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    marginLeft: 8,
  },
  rejectBtnText: {
    color: '#fff',
    fontWeight: 'bold',
  },
});
