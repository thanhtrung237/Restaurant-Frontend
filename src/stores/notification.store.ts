import { createSlice, type PayloadAction } from "@reduxjs/toolkit"

interface NotificationState {
  ringingBranch: number | null
  connectedBranch: number | null
}

const initialState: NotificationState = { ringingBranch: null, connectedBranch: null }

export const notificationSlice = createSlice({
  name: "notification",
  initialState,
  reducers: {
    ring: (state, { payload }: PayloadAction<number>) => {
      state.ringingBranch = payload
    },
    stop: (state) => {
      state.ringingBranch = null
    },
    setConnectedBranch: (state, { payload }: PayloadAction<number | null>) => {
      state.connectedBranch = payload
    },
  },
})
