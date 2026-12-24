import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import settingService from "../../services/settingService";

const initialState = {
  values: {}, // flat map, e.g. { "general.storeName": "IDENTEE", "general.phoneNumber": "8870008311", ... }
  isLoaded: false, // true once the first fetch settles (success OR failure) — lets
  // components stop treating "not loaded yet" as "permanently empty"
  isLoading: false, // a request is on its way (a second ask then waits for it instead of sending another)
};

export const fetchPublicSettings = createAsyncThunk(
  "publicSettings/fetch",
  async (_, thunkAPI) => {
    try {
      return await settingService.getPublicSettings();
    } catch (error) {
      return thunkAPI.rejectWithValue(
        error.response?.data?.message || error.message,
      );
    }
  },
  {
    // (14 Dec 2026, phone check) the logo, footer, offers, shop switch… each asked as the page opened: 8 copies of this
    // request at once. One is enough — the rest wait for its answer (on a phone the copies queued in front of the
    // page's other requests). Asking again later (admin Settings after a save) still goes through.
    condition: (_, { getState }) => !getState().publicSettings?.isLoading,
  },
);

const publicSettingsSlice = createSlice({
  name: "publicSettings",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPublicSettings.pending, (state) => {
        state.isLoading = true;
      })
      .addCase(fetchPublicSettings.fulfilled, (state, action) => {
        state.values = action.payload || {};
        state.isLoaded = true;
        state.isLoading = false;
      })
      .addCase(fetchPublicSettings.rejected, (state) => {
        state.isLoading = false;
        // Don't leave components waiting forever if this one call fails —
        // they fall back to their own hardcoded defaults either way.
        state.isLoaded = true;
      });
  },
});

export default publicSettingsSlice.reducer;
