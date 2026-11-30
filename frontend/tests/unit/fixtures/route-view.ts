import type { PageProps as LoginProps } from '../../../src/routes/login/$types';
import type { PageProps as DirectoryProps } from '../../../src/routes/(protected)/$types';
import type { PageProps as DetailProps } from '../../../src/routes/(protected)/customers/[customer_id]/$types';
import type { PageProps as EditProps } from '../../../src/routes/(protected)/customers/[customer_id]/edit/$types';
import type { PageProps as CreateProps } from '../../../src/routes/(protected)/customers/new/$types';
import type { PageProps as ProfileProps } from '../../../src/routes/(protected)/profile/$types';

export type View =
  | { name: 'error' | 'docs' }
  | { name: 'login'; props: LoginProps }
  | { name: 'customers'; props: DirectoryProps }
  | { name: 'detail'; props: DetailProps }
  | { name: 'edit'; props: EditProps }
  | { name: 'create'; props: CreateProps }
  | { name: 'profile'; props: ProfileProps };
