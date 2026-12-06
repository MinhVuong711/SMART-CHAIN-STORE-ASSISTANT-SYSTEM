import api from "../core/api-client.js";
import { getCurrentUser } from "../core/auth.js";
const id=n=>{if(!Number.isInteger(Number(n))||Number(n)<=0)throw new Error("Mã cửa hàng không hợp lệ.");return Number(n)};
export const getStoreById=n=>api.get(`/stores/${id(n)}`).then(r=>r.data);
export const getStores=async(page=1,limit=10,viewer=null)=>{
  if(location.search.includes("preview=1"))return [];
  const user=viewer || await getCurrentUser();
  if(user?.role!=="admin")return user?.store_id?[await getStoreById(user.store_id)]:[];
  return api.get(`/stores?page=${page}&limit=${limit}`).then(r=>{
    const payload=r.data;
    // Store service versions may return either the legacy array or a
    // paginated wrapper ({ value: [...], Count: n }). Keep the UI contract
    // as an array so the store selector can render real branches.
    if(Array.isArray(payload)) return payload;
    if(Array.isArray(payload?.value)) return payload.value;
    if(Array.isArray(payload?.stores)) return payload.stores;
    return [];
  });
};
export const createStore=payload=>api.post("/stores",payload).then(r=>r.data);
export const updateStore=(n,payload)=>api.put(`/stores/${id(n)}`,payload).then(r=>r.data);
export const deleteStore=n=>api.delete(`/stores/${id(n)}`).then(r=>r.data);
