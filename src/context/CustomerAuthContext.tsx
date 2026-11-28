import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getCustomerAuthSession,
  loginCustomerAccount,
  logoutCustomerAccount,
  registerCustomerAccount,
  type CustomerAuthUser,
} from '../lib/dataService';

export interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  mobile: string;
  addressLine: string;
  area: string;
  city: string;
  pincode: string;
  isDefault?: boolean;
}

const ADDRESSES_KEY = 'poonthalir_customer_addresses_v1';
const LOCATION_KEY = 'poonthalir_selected_location_v1';

interface CustomerAuthContextValue {
  customer: CustomerAuthUser | null;
  loading: boolean;
  addresses: SavedAddress[];
  selectedLocation: string;
  setSelectedLocation: (loc: string) => void;
  refreshCustomer: () => Promise<void>;
  loginCustomer: (email: string, password: string) => Promise<CustomerAuthUser>;
  registerCustomer: (input: { name: string; email: string; password: string; mobile?: string }) => Promise<CustomerAuthUser>;
  logoutCustomer: () => Promise<void>;
  saveAddress: (addr: Omit<SavedAddress, 'id'> & { id?: string }) => void;
  deleteAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | null>(null);

function loadAddresses(): SavedAddress[] {
  try {
    const raw = window.localStorage.getItem(ADDRESSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [customer, setCustomer] = useState<CustomerAuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [addresses, setAddresses] = useState<SavedAddress[]>(loadAddresses);
  const [selectedLocation, setSelectedLocationState] = useState<string>(() => {
    try {
      return window.localStorage.getItem(LOCATION_KEY) || '';
    } catch {
      return '';
    }
  });

  const persistAddresses = (next: SavedAddress[]) => {
    setAddresses(next);
    try {
      window.localStorage.setItem(ADDRESSES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const setSelectedLocation = useCallback((loc: string) => {
    setSelectedLocationState(loc);
    try {
      if (loc) window.localStorage.setItem(LOCATION_KEY, loc);
      else window.localStorage.removeItem(LOCATION_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const refreshCustomer = useCallback(async () => {
    setLoading(true);
    try {
      const user = await getCustomerAuthSession();
      setCustomer(user);
    } catch {
      setCustomer(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCustomer();
  }, [refreshCustomer]);

  const loginCustomer = useCallback(async (email: string, password: string) => {
    const res = await loginCustomerAccount(email, password);
    setCustomer(res.user);
    return res.user;
  }, []);

  const registerCustomer = useCallback(
    async (input: { name: string; email: string; password: string; mobile?: string }) => {
      const res = await registerCustomerAccount(input);
      setCustomer(res.user);
      return res.user;
    },
    []
  );

  const logoutCustomer = useCallback(async () => {
    await logoutCustomerAccount();
    setCustomer(null);
  }, []);

  const saveAddress = useCallback(
    (input: Omit<SavedAddress, 'id'> & { id?: string }) => {
      const id = input.id || (crypto.randomUUID ? crypto.randomUUID() : `addr-${Date.now()}`);
      const isFirst = addresses.length === 0;
      const shouldBeDefault = Boolean(input.isDefault) || isFirst;
      const cleaned = addresses
        .filter((a) => a.id !== id)
        .map((a) => (shouldBeDefault ? { ...a, isDefault: false } : a));
      persistAddresses([...cleaned, { ...input, id, isDefault: shouldBeDefault }]);
      if (shouldBeDefault && input.area) {
        setSelectedLocation(`${input.area}, ${input.city || 'Coimbatore'}`);
      }
    },
    [addresses, setSelectedLocation]
  );

  const deleteAddress = useCallback(
    (id: string) => {
      const remaining = addresses.filter((a) => a.id !== id);
      if (remaining.length > 0 && !remaining.some((a) => a.isDefault)) {
        remaining[0] = { ...remaining[0], isDefault: true };
      }
      persistAddresses(remaining);
    },
    [addresses]
  );

  const setDefaultAddress = useCallback(
    (id: string) => {
      const next = addresses.map((a) => ({ ...a, isDefault: a.id === id }));
      persistAddresses(next);
      const target = next.find((a) => a.id === id);
      if (target) {
        setSelectedLocation(`${target.area || target.addressLine}, ${target.city || 'Coimbatore'}`);
      }
    },
    [addresses, setSelectedLocation]
  );

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        loading,
        addresses,
        selectedLocation,
        setSelectedLocation,
        refreshCustomer,
        loginCustomer,
        registerCustomer,
        logoutCustomer,
        saveAddress,
        deleteAddress,
        setDefaultAddress,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) {
    throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  }
  return ctx;
}
