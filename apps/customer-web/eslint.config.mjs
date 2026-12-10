import { createBaseEslintConfig } from '@philpzo/config/eslint';

export default createBaseEslintConfig({ extraIgnores: ['.next/**'] });
