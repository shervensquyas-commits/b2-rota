// Endereço e chave PÚBLICOS do Supabase (os mesmos que já vão dentro do app). A segurança está nas regras do banco.
export const SB_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://dxixbrcqzvybqyamjrxm.supabase.co';
export const SB_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || 'sb_publishable_JSJ28rpG6sBwkFIVtHUlvA_gEy1KyZa';
