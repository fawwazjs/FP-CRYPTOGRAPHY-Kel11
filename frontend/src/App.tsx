import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { Dashboard } from './pages/Dashboard';
import { Wallets } from './pages/Wallets';
import { Transactions } from './pages/Transactions';
import { BlockchainExplorer } from './pages/BlockchainExplorer';
import { AttackPlayground } from './pages/AttackPlayground';
import { SecurityAnalysis } from './pages/SecurityAnalysis';
import { SettingsAbout } from './pages/SettingsAbout';
import { useLanguage } from './i18n/LanguageContext';
import { api } from './services/api';
import type {
  AttackLog,
  BlockchainOverview,
  DashboardData,
  PageId,
  SecurityStatistics,
  SystemInfo,
  Transaction,
  Wallet,
} from './types';

export const App: React.FC = () => {
  const { lang } = useLanguage();
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [blockchain, setBlockchain] = useState<BlockchainOverview | null>(null);
  const [securityStats, setSecurityStats] = useState<SecurityStatistics | null>(null);
  const [attackHistory, setAttackHistory] = useState<AttackLog[]>([]);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);

  const loadAllData = useCallback(async (isInitial = false) => {
    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError(null);
    try {
      const [dashRes, walletsRes, txsRes, chainRes, statsRes, historyRes, sysRes] =
        await Promise.all([
          api.getDashboard(),
          api.listWallets(),
          api.listTransactions(),
          api.getBlockchain(),
          api.getSecurityStatistics(),
          api.getAttackHistory(),
          api.getSystemInfo(),
        ]);
      setDashboard(dashRes);
      setWallets(walletsRes);
      setTransactions(txsRes);
      setBlockchain(chainRes);
      setSecurityStats(statsRes);
      setAttackHistory(historyRes);
      setSystemInfo(sysRes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'id'
            ? 'Tidak dapat terhubung ke backend API. Pastikan FastAPI berjalan di port 8000.'
            : 'Unable to connect to backend API. Ensure FastAPI is running on port 8000.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [lang]);

  useEffect(() => {
    void loadAllData(true);
  }, [loadAllData]);

  const handleRefresh = useCallback(async () => {
    await loadAllData(false);
  }, [loadAllData]);

  return (
    <AppShell
      activePage={activePage}
      onNavigate={setActivePage}
      chainStatus={blockchain?.status ?? 'VALID'}
      chainLength={blockchain?.chain_length ?? 0}
      onRefresh={() => void handleRefresh()}
      isRefreshing={refreshing}
    >
      {activePage === 'dashboard' && (
        <Dashboard
          data={dashboard}
          loading={loading}
          error={error}
          onNavigate={setActivePage}
        />
      )}
      {activePage === 'wallets' && (
        <Wallets wallets={wallets} onRefresh={handleRefresh} />
      )}
      {activePage === 'transactions' && (
        <Transactions
          wallets={wallets}
          transactions={transactions}
          onRefresh={handleRefresh}
        />
      )}
      {activePage === 'explorer' && (
        <BlockchainExplorer blockchain={blockchain} onRefresh={handleRefresh} />
      )}
      {activePage === 'playground' && (
        <AttackPlayground
          wallets={wallets}
          transactions={transactions}
          blocks={blockchain?.blocks ?? []}
          onRefresh={handleRefresh}
        />
      )}
      {activePage === 'security' && (
        <SecurityAnalysis stats={securityStats} history={attackHistory} />
      )}
      {activePage === 'settings' && (
        <SettingsAbout systemInfo={systemInfo} onRefresh={handleRefresh} />
      )}
    </AppShell>
  );
};

export default App;
