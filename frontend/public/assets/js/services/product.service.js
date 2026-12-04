import api from "../core/api-client.js";

const validStoreId = (value) => {
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
    throw new Error("Cửa hàng không hợp lệ");
  }
  return Number(value);
};

const validProductId = (value) => {
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
    throw new Error("Mã sản phẩm không hợp lệ");
  }
  return Number(value);
};

const validCategoryId = (value) => {
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
    throw new Error("Mã danh mục không hợp lệ");
  }
  return Number(value);
};

export const getProducts = (storeId) => api
  .get(`/products/${validStoreId(storeId)}/products`)
  .then((response) => response.data);

export const getProductById = (storeId, productId) => api
  .get(`/products/${validStoreId(storeId)}/products/${validProductId(productId)}`)
  .then((response) => response.data);

export const createProduct = (storeId, payload) => api
  .post(`/products/${validStoreId(storeId)}/products`, payload)
  .then((response) => response.data);

export const updateProduct = (storeId, productId, payload) => api
  .put(`/products/${validStoreId(storeId)}/products/${validProductId(productId)}`, payload)
  .then((response) => response.data);

export const deleteProduct = (storeId, productId) => api
  .delete(`/products/${validStoreId(storeId)}/products/${validProductId(productId)}`)
  .then((response) => response.data);

export const getCategories = () => api
  .get("/products/categories")
  .then((response) => response.data);

export const createCategory = (payload) => api
  .post("/products/categories", payload)
  .then((response) => response.data);

export const updateCategory = (categoryId, payload) => api
  .put(`/products/categories/${validCategoryId(categoryId)}`, payload)
  .then((response) => response.data);

export const deleteCategory = (categoryId) => api
  .delete(`/products/categories/${validCategoryId(categoryId)}`)
  .then((response) => response.data);
