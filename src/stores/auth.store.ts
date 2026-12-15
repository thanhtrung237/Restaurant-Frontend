import { createSlice, type PayloadAction } from "@reduxjs/toolkit"
import type { Account } from "@/types/models"
import type { AppRole } from "@/config/roles"
import { readPersistedState, writePersistedState } from "./persisted-state"

interface SessionSelection {
  account: Account | null
  role: AppRole | null
  branchId: number | null
  assignmentId: number | null
}

interface AuthState extends SessionSelection {
  isAuthenticated: boolean
}

export type AuthSelection = {
  account: Account
  role: AppRole
  branchId: number | null
  assignmentId: number
}

export const AUTH_SELECTION_KEY = "pho-viet-auth"

const emptyAuth: AuthState = {
  account: null,
  role: null,
  branchId: null,
  assignmentId: null,
  isAuthenticated: false,
}

export const authSlice = createSlice({
  name: "auth",
  initialState: (): AuthState => {
    const saved = readPersistedState<SessionSelection>(AUTH_SELECTION_KEY)?.state
    return {
      ...emptyAuth,
      account: saved?.account ?? null,
      role: saved?.role ?? null,
      branchId: saved?.branchId ?? null,
      assignmentId: saved?.assignmentId ?? null,
    }
  },
  reducers: {
    setSession: (_state, { payload }: PayloadAction<AuthSelection>): AuthState => ({
      ...payload,
      isAuthenticated: true,
    }),
    confirmSession: (state) => {
      state.isAuthenticated = true
    },
    clearSession: () => emptyAuth,
  },
})

export function persistAuthSelection({ account, role, branchId, assignmentId }: AuthState) {
  writePersistedState(AUTH_SELECTION_KEY, 1, { account, role, branchId, assignmentId })
}
