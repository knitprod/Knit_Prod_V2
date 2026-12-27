import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Search,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  PERMISSION_TABS,
  USER_DEPARTMENTS,
  USER_DESIGNATIONS,
  USER_PERMISSION_LEVELS,
  evaluatePasswordStrength,
  type SanitizedUserRecord,
  type TabAccessLevel,
  type UserAccountStatus,
  type UserAccountType,
  type UserDepartment,
  type UserPermissionLevel,
} from '../../../shared/adminMasterEngine.ts';
import { apiFetch } from '../../lib/api.ts';

type FormStep = 'employee' | 'contact' | 'access' | 'security';

const FORM_STEPS: Array<{ id: FormStep; label: string; shortLabel: string; icon: typeof UserIcon }> = [
  { id: 'employee', label: 'Employee Information', shortLabel: 'Employee', icon: UserIcon },
  { id: 'contact', label: 'Contact Details', shortLabel: 'Contact', icon: Mail },
  { id: 'access', label: 'Access, Units, Buyers & Permissions', shortLabel: 'Access & RBAC', icon: ShieldCheck },
  { id: 'security', label: 'Credentials & Security', shortLabel: 'Security', icon: KeyRound },
];

const ACCESS_LEVELS: TabAccessLevel[] = ['Full Access', 'View Only', 'No Access'];

function buildInitialTabPermissions(
  user: SanitizedUserRecord | null,
  defaultLevel: TabAccessLevel = 'View Only'
): Record<string, TabAccessLevel> {
  const map: Record<string, TabAccessLevel> = {};
  for (const tab of PERMISSION_TABS) {
    if (user) {
      map[tab.id] =
        user.tabPermissions[tab.id] ??
        (user.allowedTabs.includes(tab.id) ? defaultLevel : 'No Access');
    } else {
      map[tab.id] =
        tab.group === 'Administration'
          ? 'No Access'
          : tab.id === 'Dashboard' || tab.id === 'Production Ledger'
          ? 'View Only'
          : 'No Access';
    }
  }
  return map;
}

export function UserFormModal({
  open,
  user,
  allUsers,
  availableUnits,
  availableBuyers,
  currentUserId,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: SanitizedUserRecord | null;
  allUsers: SanitizedUserRecord[];
  availableUnits: string[];
  availableBuyers: string[];
  currentUserId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isEditing = Boolean(user);
  const isSelf = Boolean(user && user.id === currentUserId);

  const [step, setStep] = useState<FormStep>('employee');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Step 1: Employee Information
  const [userName, setUserName] = useState('');
  const [uid, setUid] = useState('');
  const [userType, setUserType] = useState<UserAccountType>('General');
  const [department, setDepartment] = useState<UserDepartment>('Knitting');
  const [designation, setDesignation] = useState('Executive');
  const [joiningDate, setJoiningDate] = useState('');
  const [status, setStatus] = useState<UserAccountStatus>('Active');

  // Step 2: Contact Details
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('Bangladesh');

  // Step 3: Access, Units, Buyers & Module Permissions
  const [permission, setPermission] = useState<UserPermissionLevel>('Read');
  const [assignedUnits, setAssignedUnits] = useState<string[]>([]);
  const [assignedBuyers, setAssignedBuyers] = useState<string[]>([]);
  const [unitSearch, setUnitSearch] = useState('');
  const [buyerSearch, setBuyerSearch] = useState('');
  const [tabPermissions, setTabPermissions] = useState<Record<string, TabAccessLevel>>({});

  // Step 4: Credentials & Security (strictly write-only)
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [forcePasswordReset, setForcePasswordReset] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);

  // Reset form state whenever modal opens or target user changes
  useEffect(() => {
    if (!open) return;
    setStep('employee');
    setFormError('');
    setUnitSearch('');
    setBuyerSearch('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirm(false);

    if (user) {
      setUserName(user.userName);
      setUid(user.uid);
      setUserType(user.userType);
      setDepartment(
        (USER_DEPARTMENTS.includes(user.department as UserDepartment)
          ? user.department
          : 'Knitting') as UserDepartment
      );
      setDesignation(user.designation || '');
      setJoiningDate(user.joiningDate || '');
      setStatus(user.status);
      setEmail(user.email || '');
      setPhone(user.phone || '');
      setAddress(user.address || '');
      setCity(user.city || '');
      setCountry(user.country || '');
      setPermission(user.permission);
      setAssignedUnits(user.assignedUnits);
      setAssignedBuyers(user.assignedBuyers);
      setTabPermissions(
        buildInitialTabPermissions(
          user,
          user.permission === 'Read / Write' ? 'Full Access' : 'View Only'
        )
      );
      setForcePasswordReset(Boolean(user.forcePasswordReset));
      setTwoFactorEnabled(Boolean(user.twoFactorEnabled));
    } else {
      setUserName('');
      setUid('');
      setUserType('General');
      setDepartment('Knitting');
      setDesignation('Executive');
      setJoiningDate(new Date().toISOString().slice(0, 10));
      setStatus('Active');
      setEmail('');
      setPhone('');
      setAddress('');
      setCity('');
      setCountry('Bangladesh');
      setPermission('Read');
      setAssignedUnits([]);
      setAssignedBuyers([]);
      setTabPermissions(buildInitialTabPermissions(null));
      setForcePasswordReset(false);
      setTwoFactorEnabled(false);
    }
  }, [open, user]);

  // Separate Escape key listener so state updates don't re-reset the form
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    if (!q) return availableUnits;
    return availableUnits.filter((u) => u.toLowerCase().includes(q));
  }, [availableUnits, unitSearch]);

  const filteredBuyers = useMemo(() => {
    const q = buyerSearch.trim().toLowerCase();
    if (!q) return availableBuyers;
    return availableBuyers.filter((b) => b.toLowerCase().includes(q));
  }, [availableBuyers, buyerSearch]);

  const groupedTabs = useMemo(() => {
    const groups = new Map<string, typeof PERMISSION_TABS>();
    for (const tab of PERMISSION_TABS) {
      const list = groups.get(tab.group) ?? [];
      list.push(tab);
      groups.set(tab.group, list);
    }
    return Array.from(groups.entries());
  }, []);

  if (!open) return null;

  const strength = evaluatePasswordStrength(password);
  const strengthColors = [
    'bg-slate-200 dark:bg-slate-700',
    'bg-rose-500',
    'bg-amber-500',
    'bg-blue-500',
    'bg-emerald-500',
  ];

  const grantedCount = Object.values(tabPermissions).filter(
    (lvl) => lvl === 'Full Access' || lvl === 'View Only'
  ).length;

  const toggleUnit = (unitName: string) => {
    setAssignedUnits((prev) =>
      prev.includes(unitName) ? prev.filter((u) => u !== unitName) : [...prev, unitName]
    );
  };

  const toggleBuyer = (buyerName: string) => {
    setAssignedBuyers((prev) =>
      prev.includes(buyerName) ? prev.filter((b) => b !== buyerName) : [...prev, buyerName]
    );
  };

  const applyBulkTabPermission = (level: TabAccessLevel) => {
    const next: Record<string, TabAccessLevel> = {};
    for (const tab of PERMISSION_TABS) {
      next[tab.id] = level;
    }
    setTabPermissions(next);
  };

  const uidConflict =
    uid.trim().length >= 2 &&
    allUsers.some(
      (u) => (!user || u.id !== user.id) && u.uid.trim().toLowerCase() === uid.trim().toLowerCase()
    );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = userName.trim();
    const cleanUid = uid.trim();

    if (!cleanName) {
      setStep('employee');
      setFormError('User Name is required.');
      return;
    }
    if (cleanUid.length < 2) {
      setStep('employee');
      setFormError('UID must be at least 2 characters.');
      return;
    }
    if (uidConflict) {
      setStep('employee');
      setFormError(`UID "${cleanUid}" is already assigned to another user.`);
      return;
    }
    if (isSelf && status === 'Inactive') {
      setStep('employee');
      setFormError('You cannot deactivate your own active session account.');
      return;
    }
    if (userType !== 'Admin' && assignedUnits.length === 0) {
      setStep('access');
      setFormError('Non-Admin users must have at least 1 assigned factory unit.');
      return;
    }
    if (!isEditing) {
      if (password.length < 6) {
        setStep('security');
        setFormError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setStep('security');
        setFormError('Password and Confirm Password do not match.');
        return;
      }
    } else if (password.length > 0) {
      if (password.length < 6) {
        setStep('security');
        setFormError('New password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setStep('security');
        setFormError('New password and Confirm Password do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const bodyPayload: Record<string, unknown> = {
        userName: cleanName,
        uid: cleanUid,
        userType,
        department,
        designation: designation.trim(),
        joiningDate: joiningDate.trim(),
        status,
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        country: country.trim(),
        permission,
        assignedUnits,
        assignedBuyers,
        tabPermissions,
        forcePasswordReset,
        twoFactorEnabled,
      };
      if (password.length > 0) {
        bodyPayload.password = password;
      }

      await apiFetch(
        user ? `/api/admin/hub/users/${encodeURIComponent(user.id)}` : '/api/admin/hub/users',
        {
          method: user ? 'PATCH' : 'POST',
          body: JSON.stringify(bodyPayload),
        }
      );

      // Clear write-only secrets from React memory immediately
      setPassword('');
      setConfirmPassword('');

      onSaved(
        user
          ? `Updated account for "${cleanName}" (${cleanUid}).`
          : `Created account for "${cleanName}" (${cleanUid}).`
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save user account.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepIndex = FORM_STEPS.findIndex((s) => s.id === step);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit User Account' : 'Add New User Account'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Sticky Header */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {isEditing ? `Edit User — ${user?.userName}` : 'Add New User Account'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isEditing
                  ? 'Update profile, access scope, module permissions, or issue a write-only password reset.'
                  : 'Configure employee details, unit/buyer access scope, 19-tab permissions, and initial credentials.'}
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 4-Step Segmented Navigation */}
          <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {FORM_STEPS.map((s, idx) => {
              const Icon = s.icon;
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" />
                  <span className="truncate">{s.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <form id="user-hub-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-5">
          {formError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {formError}
            </div>
          )}

          {/* STEP 1: Employee Information */}
          {step === 'employee' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    User Name *
                  </label>
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="e.g., Raihan Ahmed"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Login Unique ID (UID) *
                  </label>
                  <input
                    type="text"
                    value={uid}
                    onChange={(e) => setUid(e.target.value)}
                    placeholder="e.g., EKL-1042"
                    className={`h-10 w-full rounded-lg border bg-white px-3 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 dark:bg-slate-800 dark:text-slate-100 ${
                      uidConflict
                        ? 'border-rose-500 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-blue-600 focus:ring-blue-500/20 dark:border-slate-700'
                    }`}
                  />
                  {uidConflict && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      This UID is already registered.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    User Type *
                  </label>
                  <select
                    value={userType}
                    onChange={(e) => setUserType(e.target.value as UserAccountType)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="General">General</option>
                    <option value="Admin">Admin</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Department *
                  </label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as UserDepartment)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {USER_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Designation
                  </label>
                  <input
                    list="hub-designation-options"
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="Select or type designation"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <datalist id="hub-designation-options">
                    {USER_DESIGNATIONS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Account Status
                  </label>
                  <select
                    value={status}
                    disabled={isSelf}
                    onChange={(e) => setStatus(e.target.value as UserAccountStatus)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                  {isSelf && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Your own active account cannot be deactivated.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Contact Details */}
          {step === 'contact' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@epylliongroup.com"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+880 1XXX-XXXXXX"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Factory / office street address"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    City
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g., Gazipur / Dhaka"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Country
                  </label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g., Bangladesh"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Access, Units, Buyers & 19-Tab Module Permissions */}
          {step === 'access' && (
            <div className="space-y-5">
              {/* Global Permission */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Global Permission Level
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Controls baseline read/write access alongside the per-tab matrix below.
                  </div>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  {USER_PERMISSION_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setPermission(lvl)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        permission === lvl
                          ? 'bg-blue-700 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Searchable Multi-Selects: Factory Units & Buyers */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Assigned Factory Units */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Assigned Factory Units{' '}
                      {userType !== 'Admin' && <span className="text-rose-500">*</span>}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setAssignedUnits([...availableUnits])}
                        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignedUnits([])}
                        className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="relative mb-2">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={unitSearch}
                      onChange={(e) => setUnitSearch(e.target.value)}
                      placeholder="Filter units..."
                      className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                    {filteredUnits.map((unitName) => {
                      const checked = assignedUnits.includes(unitName);
                      return (
                        <button
                          key={unitName}
                          type="button"
                          onClick={() => toggleUnit(unitName)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                            checked
                              ? 'bg-blue-50 font-semibold text-blue-800 dark:bg-blue-500/15 dark:text-blue-300'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{unitName}</span>
                          {checked && <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />}
                        </button>
                      );
                    })}
                    {filteredUnits.length === 0 && (
                      <p className="py-3 text-center text-[11px] text-slate-400">No units match.</p>
                    )}
                  </div>
                  <div className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 tabular-nums dark:border-slate-800">
                    {assignedUnits.length} selected
                    {userType === 'Admin' && assignedUnits.length === 0 ? ' (all units accessible)' : ''}
                  </div>
                </div>

                {/* Assigned Buyers */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Assigned Buyers
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setAssignedBuyers([...availableBuyers])}
                        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignedBuyers([])}
                        className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="relative mb-2">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={buyerSearch}
                      onChange={(e) => setBuyerSearch(e.target.value)}
                      placeholder="Filter buyers..."
                      className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                    {filteredBuyers.map((buyerName) => {
                      const checked = assignedBuyers.includes(buyerName);
                      return (
                        <button
                          key={buyerName}
                          type="button"
                          onClick={() => toggleBuyer(buyerName)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                            checked
                              ? 'bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{buyerName}</span>
                          {checked && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          )}
                        </button>
                      );
                    })}
                    {filteredBuyers.length === 0 && (
                      <p className="py-3 text-center text-[11px] text-slate-400">No buyers match.</p>
                    )}
                  </div>
                  <div className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 tabular-nums dark:border-slate-800">
                    {assignedBuyers.length} selected
                    {assignedBuyers.length === 0 ? ' (all buyers visible)' : ''}
                  </div>
                </div>
              </div>

              {/* 19-Tab Module Permissions Matrix */}
              <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Module & Tab Permissions Matrix ({grantedCount}/{PERMISSION_TABS.length} granted)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Set granular Full Access, View Only, or No Access per workspace tab.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyBulkTabPermission('Full Access')}
                      className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      Grant All
                    </button>
                    <button
                      type="button"
                      onClick={() => applyBulkTabPermission('View Only')}
                      className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
                    >
                      View All
                    </button>
                    <button
                      type="button"
                      onClick={() => applyBulkTabPermission('No Access')}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {groupedTabs.map(([group, tabs]) => (
                    <div key={group} className="p-3">
                      <div className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {group}
                      </div>
                      <div className="space-y-1.5">
                        {tabs.map((tab) => {
                          const current = tabPermissions[tab.id] ?? 'No Access';
                          return (
                            <div
                              key={tab.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                                {tab.label}
                              </span>
                              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                                {ACCESS_LEVELS.map((lvl) => {
                                  const selected = current === lvl;
                                  const activeStyle =
                                    lvl === 'Full Access'
                                      ? 'bg-emerald-600 text-white'
                                      : lvl === 'View Only'
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-slate-600 text-white';
                                  return (
                                    <button
                                      key={lvl}
                                      type="button"
                                      onClick={() =>
                                        setTabPermissions((prev) => ({
                                          ...prev,
                                          [tab.id]: lvl,
                                        }))
                                      }
                                      className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                                        selected
                                          ? activeStyle
                                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                                      }`}
                                    >
                                      {lvl}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Credentials & Security (Write-Only) */}
          {step === 'security' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                <strong>Write-Only Credential Vault:</strong> Passwords are never read back, stored
                in browser memory, or logged. Every password submitted here is salted and hashed on
                the server before saving.
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isEditing ? 'New Password (leave blank to keep current)' : 'Initial Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isEditing ? 'Enter only to reset password' : 'Minimum 6 characters'}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isEditing ? 'Confirm New Password' : 'Confirm Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? 'Hide confirmation' : 'Show confirmation'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {confirmPassword.length > 0 && password !== confirmPassword && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      Passwords do not match.
                    </p>
                  )}
                </div>
              </div>

              {/* Real-time 0–4 Password Strength Meter */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Password Strength
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                    {strength.label} ({strength.score}/4)
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((seg) => (
                    <div
                      key={seg}
                      className={`h-1.5 rounded-full transition-colors ${
                        strength.score >= seg
                          ? strengthColors[strength.score]
                          : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 sm:grid-cols-4">
                  <span className={strength.checks.min6 ? 'font-medium text-emerald-700 dark:text-emerald-400' : ''}>
                    {strength.checks.min6 ? '✓' : '○'} 6+ chars
                  </span>
                  <span className={strength.checks.min10 ? 'font-medium text-emerald-700 dark:text-emerald-400' : ''}>
                    {strength.checks.min10 ? '✓' : '○'} 10+ chars
                  </span>
                  <span className={strength.checks.upperAndDigit ? 'font-medium text-emerald-700 dark:text-emerald-400' : ''}>
                    {strength.checks.upperAndDigit ? '✓' : '○'} Upper & digit
                  </span>
                  <span className={strength.checks.special ? 'font-medium text-emerald-700 dark:text-emerald-400' : ''}>
                    {strength.checks.special ? '✓' : '○'} Symbol
                  </span>
                </div>
              </div>

              {/* Security Toggles */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900">
                  <input
                    type="checkbox"
                    checked={forcePasswordReset}
                    onChange={(e) => setForcePasswordReset(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Force Password Reset on Next Login
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Prompts this user to choose a new password after signing in.
                    </div>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900">
                  <input
                    type="checkbox"
                    checked={twoFactorEnabled}
                    onChange={(e) => setTwoFactorEnabled(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      2FA Policy Flag Enabled
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Marks this account as requiring two-factor verification.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          )}
        </form>

        {/* Sticky Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(FORM_STEPS[stepIndex - 1].id)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Previous
              </button>
            )}
            {stepIndex < FORM_STEPS.length - 1 && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(FORM_STEPS[stepIndex + 1].id)}
                className="h-9 rounded-lg border border-blue-200 bg-blue-50 px-3.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
              >
                Next: {FORM_STEPS[stepIndex + 1].shortLabel}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="user-hub-form"
              disabled={submitting}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{isEditing ? 'Save Changes' : 'Create User'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
