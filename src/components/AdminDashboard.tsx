import { useState, useEffect } from 'react';
import { LogOut, Users, Globe, Plus, Trash2, Shield, CreditCard as Edit2, Search, Calendar, Clock, Ban, CheckCircle, UserPlus, Activity, Lock, Smartphone } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { createUser } from '../lib/auth';
import type { User, Domain, UserDomainAccess, UserSession } from '../lib/supabase';
import { CreateUserModal } from './CreateUserModal';
import { EditUserModal } from './EditUserModal';
import ChangePasswordModal from './ChangePasswordModal';

export function AdminDashboard() {
  const { user, logout } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [userDomainMap, setUserDomainMap] = useState<Map<string, string[]>>(new Map());
  const [creatorMap, setCreatorMap] = useState<Map<string, string>>(new Map());
  const [userSessionsMap, setUserSessionsMap] = useState<Map<string, UserSession[]>>(new Map());
  const [activeTab, setActiveTab] = useState<'users' | 'domains' | 'sessions'>('users');
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sessionSearchQuery, setSessionSearchQuery] = useState('');
  const [showChangePassword, setShowChangePassword] = useState(false);

  const [newDomainName, setNewDomainName] = useState('');
  const [newDomainDisplayName, setNewDomainDisplayName] = useState('');
  const [newDomainDesc, setNewDomainDesc] = useState('');
  const [newDomainImageFile, setNewDomainImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>('');

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 10000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async () => {
    const [usersRes, domainsRes, accessRes, sessionsRes] = await Promise.all([
      supabase.from('users').select('*').order('created_at', { ascending: false }),
      supabase.from('domains').select('*').order('created_at', { ascending: false }),
      supabase.from('user_domain_access').select('user_id, domain_id'),
      supabase.from('user_sessions').select('*').order('last_active', { ascending: false })
    ]);

    if (usersRes.data) {
      setUsers(usersRes.data);

      const creatorMapping = new Map<string, string>();
      usersRes.data.forEach((u: User) => {
        if (u.created_by) {
          const creator = usersRes.data.find((cu: User) => cu.id === u.created_by);
          if (creator) {
            creatorMapping.set(u.id, creator.username);
          }
        }
      });
      setCreatorMap(creatorMapping);
    }
    if (domainsRes.data) setDomains(domainsRes.data);

    if (accessRes.data && domainsRes.data) {
      const map = new Map<string, string[]>();
      accessRes.data.forEach((access: { user_id: string; domain_id: string }) => {
        const domain = domainsRes.data.find(d => d.id === access.domain_id);
        const displayName = domain?.display_name || domain?.domain_name;
        if (displayName) {
          const existing = map.get(access.user_id) || [];
          map.set(access.user_id, [...existing, displayName]);
        }
      });
      setUserDomainMap(map);
    }

    if (sessionsRes.data) {
      const sessionsMap = new Map<string, UserSession[]>();
      sessionsRes.data.forEach((session: UserSession) => {
        const existing = sessionsMap.get(session.user_id) || [];
        sessionsMap.set(session.user_id, [...existing, session]);
      });
      setUserSessionsMap(sessionsMap);
    }
  };

  const handleCreateUser = async (userData: {
    username: string;
    password: string;
    isAdmin: boolean;
    domains: string[];
    accountDurationMonths: number;
    trialHours?: number;
  }) => {
    const newUser = await createUser(userData.username, userData.password, userData.isAdmin);
    if (newUser) {
      const accountExpiry = new Date();
      accountExpiry.setMonth(accountExpiry.getMonth() + userData.accountDurationMonths);

      const updateData: any = {
        account_expiry: accountExpiry.toISOString(),
        account_duration_months: userData.accountDurationMonths,
        created_by: user?.id,
      };

      if (userData.trialHours) {
        const trialExpiry = new Date();
        trialExpiry.setHours(trialExpiry.getHours() + userData.trialHours);
        updateData.trial_expires_at = trialExpiry.toISOString();
      }

      await supabase
        .from('users')
        .update(updateData)
        .eq('id', newUser.id);

      for (const domainId of userData.domains) {
        await supabase.from('user_domain_access').insert({
          user_id: newUser.id,
          domain_id: domainId,
          has_access: true,
        });
      }

      await loadData();
      setIsCreateUserModalOpen(false);
    }
  };

  const handleEditUser = (user: User) => {
    setEditingUser(user);
    setIsEditUserModalOpen(true);
  };

  const handleDeleteUser = async (userId: string) => {
    await supabase.from('users').delete().eq('id', userId);
    setUsers(users.filter(u => u.id !== userId));
  };

  const handleToggleBlockUser = async (userId: string, currentBlockStatus: boolean) => {
    const { data } = await supabase
      .from('users')
      .update({ is_blocked: !currentBlockStatus })
      .eq('id', userId)
      .select()
      .single();

    if (data) {
      setUsers(users.map(u => u.id === userId ? data : u));
    }
  };

  const handleDeleteFingerprint = async (userId: string) => {
    const confirmed = window.confirm('Are you sure you want to delete the device fingerprint? This will allow the user to log in from a new device.');
    if (!confirmed) return;

    const { error } = await supabase
      .from('user_sessions')
      .delete()
      .eq('user_id', userId);

    if (!error) {
      await loadData();
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setNewDomainImageFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCreateDomain = async (e: React.FormEvent) => {
    e.preventDefault();

    let imageUrl = null;

    if (newDomainImageFile) {
      const fileExt = newDomainImageFile.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('domain-images')
        .upload(fileName, newDomainImageFile);

      if (!uploadError) {
        const { data: { publicUrl } } = supabase.storage
          .from('domain-images')
          .getPublicUrl(fileName);
        imageUrl = publicUrl;
      }
    }

    const { data } = await supabase
      .from('domains')
      .insert({
        domain_name: newDomainName,
        display_name: newDomainDisplayName || null,
        description: newDomainDesc,
        image_url: imageUrl
      })
      .select()
      .single();

    if (data) {
      setDomains([data, ...domains]);
      setNewDomainName('');
      setNewDomainDisplayName('');
      setNewDomainDesc('');
      setNewDomainImageFile(null);
      setImagePreview('');
    }
  };

  const handleDeleteDomain = async (domainId: string) => {
    await supabase.from('domains').delete().eq('id', domainId);
    setDomains(domains.filter(d => d.id !== domainId));
  };


  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 relative">
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat opacity-10"
        style={{ backgroundImage: 'url(/bmw_m_wallpaper_m4_csl_motorblock_badge_desktop.jpg.asset.1736439928962.webp)' }}
      />
      <div className="relative z-10">
      <nav className="bg-slate-900/50 backdrop-blur-xl border-b border-slate-700/50 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-20">
            <div className="flex items-center space-x-4">
              <div className="bg-gradient-to-br from-blue-500 to-cyan-500 p-3 rounded-xl shadow-lg">
                <Shield className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">Domain Manager</h1>
                <p className="text-xs text-slate-400">Secure Access Control</p>
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-right">
                <p className="text-xs text-slate-400">Logged in as</p>
                <p className="text-sm font-semibold text-white">{user?.username}</p>
              </div>
              <button
                onClick={() => setShowChangePassword(true)}
                className="flex items-center space-x-2 px-5 py-2.5 bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 hover:text-blue-200 rounded-xl transition-all duration-200 border border-blue-500/30 shadow-md hover:shadow-lg"
              >
                <Lock className="w-4 h-4" />
                <span className="font-medium">Change Password</span>
              </button>
              <button
                onClick={logout}
                className="flex items-center space-x-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl transition-all duration-200 border border-slate-700 shadow-md hover:shadow-lg"
              >
                <LogOut className="w-4 h-4" />
                <span className="font-medium">Logout</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex gap-3 mb-10">
          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-3 px-8 py-4 rounded-2xl font-semibold transition-all duration-200 shadow-lg ${
              activeTab === 'users'
                ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-blue-500/30 scale-105'
                : 'bg-slate-800/50 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-700/50'
            }`}
          >
            <Users className="w-5 h-5" />
            <span>Users</span>
          </button>
          {user?.is_super_admin && (
            <button
              onClick={() => setActiveTab('domains')}
              className={`flex items-center gap-3 px-8 py-4 rounded-2xl font-semibold transition-all duration-200 shadow-lg ${
                activeTab === 'domains'
                  ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-blue-500/30 scale-105'
                  : 'bg-slate-800/50 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-700/50'
              }`}
            >
              <Globe className="w-5 h-5" />
              <span>Domains</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('sessions')}
            className={`flex items-center gap-3 px-8 py-4 rounded-2xl font-semibold transition-all duration-200 shadow-lg ${
              activeTab === 'sessions'
                ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-blue-500/30 scale-105'
                : 'bg-slate-800/50 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-700/50'
            }`}
          >
            <Activity className="w-5 h-5" />
            <span>Active Sessions</span>
          </button>
        </div>

        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="bg-slate-800/30 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-700/50 overflow-hidden">
              <div className="bg-gradient-to-r from-slate-800/80 to-slate-800/60 px-8 py-6 border-b border-slate-700/50">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">User Management</h2>
                    <p className="text-sm text-slate-400">Manage users and their domain access</p>
                  </div>
                  <button
                    onClick={() => setIsCreateUserModalOpen(true)}
                    className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-500 to-cyan-500 text-white rounded-xl hover:from-blue-600 hover:to-cyan-600 transition-all duration-200 font-semibold shadow-lg shadow-blue-500/30 hover:scale-105"
                  >
                    <Plus className="w-5 h-5" />
                    <span>New User</span>
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Search className="h-5 w-5 text-slate-400" />
                  </div>
                  <input
                    type="text"
                    placeholder="Search users by username..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 bg-slate-900/60 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-400">
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded bg-red-900/20 border border-red-500/50 flex items-center justify-center">
                      <div className="w-2 h-2 bg-red-500 rounded"></div>
                    </div>
                    <span>Expired Account/Trial</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded bg-orange-900/20 border border-orange-500/50 flex items-center justify-center">
                      <div className="w-2 h-2 bg-orange-500 rounded"></div>
                    </div>
                    <span>Blocked Account</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Edit2 className="w-4 h-4 text-blue-400" />
                    <span>Edit User</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Ban className="w-4 h-4 text-orange-400" />
                    <span>Block User</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-400" />
                    <span>Unblock User</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-purple-400" />
                    <span>Clear Device</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Trash2 className="w-4 h-4 text-red-400" />
                    <span>Delete User</span>
                  </div>
                </div>
              </div>
              <div className="p-6">
                {users.length === 0 ? (
                  <div className="text-center py-16">
                    <Users className="w-16 h-16 text-slate-600 mx-auto mb-4" />
                    <p className="text-slate-400 text-lg">No users yet</p>
                    <p className="text-slate-500 text-sm">Create your first user to get started</p>
                  </div>
                ) : (
                  <div className="grid gap-3">
                    {users
                      .filter((u) => u.username.toLowerCase().includes(searchQuery.toLowerCase()))
                      .map((u) => {
                        const isTrialExpired = u.trial_expires_at && new Date(u.trial_expires_at) < new Date();
                        const isAccountExpired = u.account_expiry && new Date(u.account_expiry) < new Date();
                        const isExpired = isTrialExpired || isAccountExpired;

                        return (
                      <div key={u.id} className={`group flex items-start justify-between p-5 rounded-xl border transition-all duration-200 hover:shadow-lg ${
                        isExpired
                          ? 'bg-red-900/20 border-red-500/50 hover:bg-red-900/30 hover:border-red-500/70'
                          : u.is_blocked
                          ? 'bg-orange-900/20 border-orange-500/50 hover:bg-orange-900/30 hover:border-orange-500/70'
                          : 'bg-slate-900/40 hover:bg-slate-900/60 border-slate-700/50 hover:border-slate-600'
                      }`}>
                        <div className="flex items-start gap-4 flex-1">
                          <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-lg shrink-0 ${
                            u.is_admin
                              ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30'
                              : 'bg-gradient-to-br from-blue-500 to-cyan-500 text-white shadow-lg shadow-blue-500/30'
                          }`}>
                            {u.username.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-white font-semibold text-lg mb-1">{u.username}</p>
                            <div className="flex flex-wrap items-center gap-3 text-sm">
                              <span className={`font-medium ${
                                u.is_admin ? 'text-amber-400' : 'text-cyan-400'
                              }`}>
                                {u.is_admin ? 'Administrator' : 'User'}
                              </span>
                              {userDomainMap.get(u.id) && userDomainMap.get(u.id)!.length > 0 && (
                                <>
                                  <span className="text-slate-600">•</span>
                                  <span className="text-slate-400 flex items-center gap-1">
                                    <Globe className="w-3.5 h-3.5" />
                                    {userDomainMap.get(u.id)!.length} {userDomainMap.get(u.id)!.length === 1 ? 'domain' : 'domains'}
                                  </span>
                                </>
                              )}
                              {u.account_duration_months && (
                                <>
                                  <span className="text-slate-600">•</span>
                                  <span className="text-slate-400 flex items-center gap-1">
                                    <Calendar className="w-3.5 h-3.5" />
                                    {u.account_duration_months} month{u.account_duration_months > 1 ? 's' : ''} access
                                  </span>
                                </>
                              )}
                              {u.account_expiry && (
                                <>
                                  <span className="text-slate-600">•</span>
                                  <span className={`flex items-center gap-1 font-medium ${
                                    new Date(u.account_expiry) < new Date() ? 'text-red-400' : 'text-green-400'
                                  }`}>
                                    <Clock className="w-3.5 h-3.5" />
                                    {new Date(u.account_expiry) < new Date() ? 'Expired' : 'Active'}
                                  </span>
                                </>
                              )}
                              {u.trial_expires_at && (
                                <>
                                  <span className="text-slate-600">•</span>
                                  <span className={`flex items-center gap-1 font-medium px-2 py-0.5 rounded ${
                                    new Date(u.trial_expires_at) < new Date()
                                      ? 'text-red-400 bg-red-500/20'
                                      : 'text-orange-400'
                                  }`}>
                                    <Clock className="w-3.5 h-3.5" />
                                    Trial {new Date(u.trial_expires_at) < new Date() ? 'Inactive' : 'Active'} - {new Date(u.trial_expires_at).toLocaleDateString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })}
                                  </span>
                                </>
                              )}
                            </div>
                            {userDomainMap.get(u.id) && userDomainMap.get(u.id)!.length > 0 && (
                              <div className="mt-2.5">
                                <p className="text-xs font-medium text-slate-500 mb-1.5">Active Domains:</p>
                                <div className="flex flex-wrap gap-1.5">
                                  {userDomainMap.get(u.id)!.map((domainName) => (
                                    <span
                                      key={domainName}
                                      className="px-2.5 py-1 bg-blue-500/10 text-blue-300 text-xs font-medium rounded-lg border border-blue-500/20"
                                    >
                                      {domainName}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                            {userSessionsMap.get(u.id) && userSessionsMap.get(u.id)!.length > 0 && (
                              <div className="mt-2.5 p-2.5 bg-green-500/10 border border-green-500/20 rounded-lg">
                                <div className="flex items-center gap-2 text-xs">
                                  <Activity className="w-3.5 h-3.5 text-green-400" />
                                  <span className="text-green-400 font-semibold">
                                    {userSessionsMap.get(u.id)!.length} Active Session{userSessionsMap.get(u.id)!.length > 1 ? 's' : ''}
                                  </span>
                                  <span className="text-slate-500">•</span>
                                  <span className="text-slate-400">
                                    Last active: {new Date(userSessionsMap.get(u.id)![0].last_active).toLocaleString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })}
                                  </span>
                                </div>
                                {userSessionsMap.get(u.id)![0].device_fingerprint && (
                                  <div className="mt-2 pt-2 border-t border-green-500/20 flex items-center gap-2 text-xs">
                                    <span className="font-medium text-slate-300">Device ID:</span>
                                    <span className="font-mono text-blue-400">{userSessionsMap.get(u.id)![0].device_fingerprint.slice(0, 16)}...</span>
                                  </div>
                                )}
                              </div>
                            )}
                            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                              {creatorMap.get(u.id) && (
                                <span className="flex items-center gap-1">
                                  <UserPlus className="w-3 h-3" />
                                  Created by {creatorMap.get(u.id)}
                                </span>
                              )}
                              {u.created_at && (
                                <>
                                  {creatorMap.get(u.id) && <span>•</span>}
                                  <span>
                                    {new Date(u.created_at).toLocaleDateString('en-US', {
                                      year: 'numeric',
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })}
                                  </span>
                                </>
                              )}
                              {u.account_expiry && (
                                <>
                                  <span>•</span>
                                  <span className={`font-medium ${
                                    new Date(u.account_expiry) < new Date() ? 'text-red-400' : 'text-green-400'
                                  }`}>
                                    Expires: {new Date(u.account_expiry).toLocaleDateString('en-US', {
                                      year: 'numeric',
                                      month: 'short',
                                      day: 'numeric'
                                    })}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleEditUser(u)}
                            className="p-3 text-blue-400 hover:text-blue-300 hover:bg-blue-500/20 rounded-xl transition-all duration-200 hover:scale-110"
                            title="Edit user"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          {u.id !== user?.id && (
                            <>
                              {userSessionsMap.get(u.id) && userSessionsMap.get(u.id)!.length > 0 && (
                                <button
                                  onClick={() => handleDeleteFingerprint(u.id)}
                                  className="p-3 text-purple-400 hover:text-purple-300 hover:bg-purple-500/20 rounded-xl transition-all duration-200 hover:scale-110"
                                  title="Clear device fingerprint"
                                >
                                  <Smartphone className="w-5 h-5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleToggleBlockUser(u.id, u.is_blocked)}
                                className={`p-3 rounded-xl transition-all duration-200 hover:scale-110 ${
                                  u.is_blocked
                                    ? 'text-green-400 hover:text-green-300 hover:bg-green-500/20'
                                    : 'text-orange-400 hover:text-orange-300 hover:bg-orange-500/20'
                                }`}
                                title={u.is_blocked ? 'Unblock user' : 'Block user'}
                              >
                                {u.is_blocked ? <CheckCircle className="w-5 h-5" /> : <Ban className="w-5 h-5" />}
                              </button>
                              <button
                                onClick={() => handleDeleteUser(u.id)}
                                className="p-3 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded-xl transition-all duration-200 hover:scale-110"
                                title="Delete user"
                              >
                                <Trash2 className="w-5 h-5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'domains' && user?.is_super_admin && (
          <div className="space-y-6">
            <div className="bg-slate-800/30 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-700/50 overflow-hidden">
              <div className="bg-gradient-to-r from-slate-800/80 to-slate-800/60 px-8 py-6 border-b border-slate-700/50">
                <h2 className="text-2xl font-bold text-white mb-1">Add New Domain</h2>
                <p className="text-sm text-slate-400">Register a new domain for access control</p>
              </div>
              <div className="p-6">
                <form onSubmit={handleCreateDomain} className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">Domain URL</label>
                      <input
                        type="text"
                        value={newDomainName}
                        onChange={(e) => setNewDomainName(e.target.value)}
                        placeholder="example.com"
                        required
                        className="w-full px-4 py-3 bg-slate-900/60 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                      />
                      <p className="text-xs text-slate-500 mt-1">The actual URL (hidden from users)</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">Display Name</label>
                      <input
                        type="text"
                        value={newDomainDisplayName}
                        onChange={(e) => setNewDomainDisplayName(e.target.value)}
                        placeholder="My App"
                        className="w-full px-4 py-3 bg-slate-900/60 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                      />
                      <p className="text-xs text-slate-500 mt-1">Name shown to customers</p>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">Description</label>
                    <input
                      type="text"
                      value={newDomainDesc}
                      onChange={(e) => setNewDomainDesc(e.target.value)}
                      placeholder="Production environment"
                      className="w-full px-4 py-3 bg-slate-900/60 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">Domain Image (Optional)</label>
                    <div className="flex items-center gap-4">
                      {imagePreview && (
                        <div className="w-20 h-20 rounded-xl overflow-hidden border-2 border-slate-600">
                          <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                        </div>
                      )}
                      <div className="flex-1">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageChange}
                          className="block w-full text-sm text-slate-400 file:mr-4 file:py-3 file:px-6 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-blue-500 file:text-white hover:file:bg-blue-600 file:cursor-pointer file:transition-all"
                        />
                        <p className="text-xs text-slate-500 mt-2">Upload an image file (PNG, JPG, etc.)</p>
                      </div>
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-500 to-cyan-500 text-white rounded-xl hover:from-blue-600 hover:to-cyan-600 transition-all duration-200 font-semibold shadow-lg shadow-blue-500/30 hover:scale-105"
                  >
                    <Plus className="w-5 h-5" />
                    <span>Add Domain</span>
                  </button>
                </form>
              </div>
            </div>

            <div className="bg-slate-800/30 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-700/50 overflow-hidden">
              <div className="bg-gradient-to-r from-slate-800/80 to-slate-800/60 px-8 py-6 border-b border-slate-700/50">
                <h2 className="text-2xl font-bold text-white mb-1">All Domains</h2>
                <p className="text-sm text-slate-400">Manage registered domains</p>
              </div>
              <div className="p-6">
                {domains.length === 0 ? (
                  <div className="text-center py-16">
                    <Globe className="w-16 h-16 text-slate-600 mx-auto mb-4" />
                    <p className="text-slate-400 text-lg">No domains registered</p>
                    <p className="text-slate-500 text-sm">Add your first domain to start managing access</p>
                  </div>
                ) : (
                  <div className="grid gap-3">
                    {domains.map((d) => (
                      <div key={d.id} className="group flex items-center justify-between p-5 bg-slate-900/40 hover:bg-slate-900/60 rounded-xl border border-slate-700/50 hover:border-slate-600 transition-all duration-200 hover:shadow-lg">
                        <div className="flex items-center gap-4">
                          {d.image_url ? (
                            <div className="w-12 h-12 rounded-xl overflow-hidden shadow-lg shrink-0">
                              <img
                                src={d.image_url}
                                alt={d.domain_name}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                  e.currentTarget.parentElement!.innerHTML = `
                                    <div class="w-12 h-12 rounded-xl bg-gradient-to-br from-green-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-green-500/30">
                                      <svg class="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                                      </svg>
                                    </div>
                                  `;
                                }}
                              />
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-green-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-green-500/30">
                              <Globe className="w-6 h-6 text-white" />
                            </div>
                          )}
                          <div>
                            <p className="text-white font-semibold text-lg">{d.domain_name}</p>
                            <p className="text-slate-400 text-sm">{d.description || 'No description'}</p>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteDomain(d.id)}
                          className="p-3 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded-xl transition-all duration-200 hover:scale-110"
                          title="Delete domain"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'sessions' && (
          <div className="space-y-6">
            <div className="bg-slate-800/30 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-700/50 overflow-hidden">
              <div className="bg-gradient-to-r from-slate-800/80 to-slate-800/60 px-8 py-6 border-b border-slate-700/50">
                <div className="mb-5">
                  <h2 className="text-2xl font-bold text-white mb-1">Active Sessions</h2>
                  <p className="text-sm text-slate-400">Monitor all active user sessions in real-time</p>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Search className="h-5 w-5 text-slate-400" />
                  </div>
                  <input
                    type="text"
                    placeholder="Search sessions by username or IP address..."
                    value={sessionSearchQuery}
                    onChange={(e) => setSessionSearchQuery(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 bg-slate-900/60 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>
              <div className="p-6">
                {Array.from(userSessionsMap.entries()).length === 0 ? (
                  <div className="text-center py-16">
                    <Activity className="w-16 h-16 text-slate-600 mx-auto mb-4" />
                    <p className="text-slate-400 text-lg">No active sessions</p>
                    <p className="text-slate-500 text-sm">Users will appear here when they log in</p>
                  </div>
                ) : (
                  <div className="grid gap-3">
                    {Array.from(userSessionsMap.entries())
                      .filter(([userId, sessions]) => {
                        const sessionUser = users.find(u => u.id === userId);
                        if (!sessionUser) return false;

                        const query = sessionSearchQuery.toLowerCase();
                        const matchesUsername = sessionUser.username.toLowerCase().includes(query);
                        const matchesIP = sessions.some(s =>
                          s.ip_address?.toLowerCase().includes(query)
                        );

                        return matchesUsername || matchesIP;
                      })
                      .map(([userId, sessions]) => {
                        const sessionUser = users.find(u => u.id === userId);
                        if (!sessionUser) return null;

                        return sessions.map((session) => (
                        <div key={session.id} className="group flex items-start justify-between p-5 bg-slate-900/40 hover:bg-slate-900/60 rounded-xl border border-slate-700/50 hover:border-slate-600 transition-all duration-200 hover:shadow-lg">
                          <div className="flex items-start gap-4 flex-1">
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-lg shrink-0 ${
                              sessionUser.is_admin
                                ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30'
                                : 'bg-gradient-to-br from-blue-500 to-cyan-500 text-white shadow-lg shadow-blue-500/30'
                            }`}>
                              {sessionUser.username.charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-white font-semibold text-lg mb-1">{sessionUser.username}</p>
                              <div className="flex flex-wrap items-center gap-3 text-sm mb-2">
                                <span className={`font-medium ${
                                  sessionUser.is_admin ? 'text-amber-400' : 'text-cyan-400'
                                }`}>
                                  {sessionUser.is_admin ? 'Administrator' : 'User'}
                                </span>
                                <span className="text-slate-600">•</span>
                                <span className="text-green-400 flex items-center gap-1">
                                  <Activity className="w-3.5 h-3.5" />
                                  Active Session
                                </span>
                              </div>
                              <div className="space-y-1.5 text-xs text-slate-400">
                                <div className="flex items-center gap-2">
                                  <Clock className="w-3.5 h-3.5" />
                                  <span className="font-medium text-slate-300">Last Active:</span>
                                  <span>
                                    {new Date(session.last_active).toLocaleString('en-US', {
                                      year: 'numeric',
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit'
                                    })}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Calendar className="w-3.5 h-3.5" />
                                  <span className="font-medium text-slate-300">Session Started:</span>
                                  <span>
                                    {new Date(session.created_at).toLocaleString('en-US', {
                                      year: 'numeric',
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })}
                                  </span>
                                </div>
                                {session.ip_address && (
                                  <div className="flex items-center gap-2">
                                    <Globe className="w-3.5 h-3.5" />
                                    <span className="font-medium text-slate-300">IP Address:</span>
                                    <span className="font-mono text-blue-400">{session.ip_address}</span>
                                  </div>
                                )}
                                {session.device_fingerprint && (
                                  <div className="flex items-center gap-2">
                                    <Shield className="w-3.5 h-3.5" />
                                    <span className="font-medium text-slate-300">Device Fingerprint:</span>
                                    <span className="font-mono text-blue-400 break-all">{session.device_fingerprint}</span>
                                  </div>
                                )}
                                {session.user_agent && (
                                  <div className="flex items-start gap-2 mt-2 pt-2 border-t border-slate-700/50">
                                    <span className="font-medium text-slate-300">Device:</span>
                                    <span className="flex-1 break-all">{session.user_agent}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ));
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

      </div>
      </div>

      <CreateUserModal
        isOpen={isCreateUserModalOpen}
        onClose={() => setIsCreateUserModalOpen(false)}
        onCreateUser={handleCreateUser}
        domains={domains}
      />

      <EditUserModal
        isOpen={isEditUserModalOpen}
        onClose={() => {
          setIsEditUserModalOpen(false);
          setEditingUser(null);
        }}
        onUpdateUser={loadData}
        user={editingUser}
        domains={domains}
      />

      {showChangePassword && user && (
        <ChangePasswordModal
          userId={user.id}
          onClose={() => setShowChangePassword(false)}
        />
      )}
    </div>
  );
}