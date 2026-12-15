import { createSlice, type PayloadAction } from "@reduxjs/toolkit"

interface NotificationState {
  ringingBranch: number | null
}

const initialState: NotificationState = { ringingBranch: null }

export const notificationSlice = createSlice({
  name: "notification",
  initialState,
  reducers: {
    ring: (state, { payload }: PayloadAction<number>) => {
      state.ringingBranch = payload
    },
    stop: () => initialState,
  },
})
