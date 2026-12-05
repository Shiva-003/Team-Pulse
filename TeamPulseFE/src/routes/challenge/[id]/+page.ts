import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const load: PageLoad = ({ params }) => {
  if (!UUID.test(params.id)) error(404, 'Challenge not found');
  return { id: params.id };
};
