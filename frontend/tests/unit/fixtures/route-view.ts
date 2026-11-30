import type { PageProps as LoginProps } from '../../../src/routes/login/$types';
import type { PageProps as DirectoryProps } from '../../../src/routes/(protected)/$types';
import type { PageProps as DetailProps } from '../../../src/routes/(protected)/customers/[customer_id]/$types';

export type View =
  | { name: 'error' | 'docs' | 'catalog' }
  | { name: 'login'; props: LoginProps }
  | { name: 'customers'; props: DirectoryProps }
  | { name: 'detail'; props: DetailProps };
