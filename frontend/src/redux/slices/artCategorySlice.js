import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import artCategoryService from "../../services/artCategoryService";

const initialState = { items: [], isLoading: false, loadError: "" };

export const fetchArtCategories = createAsyncThunk(
  "artCategory/fetchAll",
  async () => artCategoryService.getArtCategories(),
);

export const createArtCategory = createAsyncThunk(
  "artCategory/create",
  async ({ name, thumbnailFile }) =>
    artCategoryService.createArtCategory(name, thumbnailFile),
);

// refused while the group still has designs — the reason comes back to the page
export const deleteArtCategory = createAsyncThunk(
  "artCategory/delete",
  async (id, { rejectWithValue }) => {
    try {
      await artCategoryService.deleteArtCategory(id);
      return id;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || err.message);
    }
  },
);

const artCategorySlice = createSlice({
  name: "artCategory",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchArtCategories.pending, (state) => {
        state.isLoading = true;
        state.loadError = "";
      })
      .addCase(fetchArtCategories.fulfilled, (state, action) => {
        state.isLoading = false;
        state.items = action.payload;
      })
      // (14 Dec 2026) a failed load used to leave isLoading on for ever (Design groups kept spinning); now it stops,
      // with the reason in loadError
      .addCase(fetchArtCategories.rejected, (state, action) => {
        state.isLoading = false;
        state.loadError = action.error?.message || "Couldn't load the design groups.";
      })
      .addCase(createArtCategory.fulfilled, (state, action) => {
        state.items.push(action.payload);
      })
      .addCase(deleteArtCategory.fulfilled, (state, action) => {
        state.items = state.items.filter((i) => i._id !== action.payload);
      });
  },
});

export default artCategorySlice.reducer;