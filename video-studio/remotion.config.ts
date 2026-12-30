import path from 'node:path';
import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setPublicDir(path.resolve(process.cwd(), '../public'));

Config.overrideWebpackConfig((currentConfig) => {
  const srcPath = path.resolve(process.cwd(), '../src');
  const localNodeModules = path.resolve(process.cwd(), 'node_modules');

  return {
    ...currentConfig,
    resolve: {
      ...currentConfig.resolve,
      alias: {
        ...(currentConfig.resolve?.alias ?? {}),
        '@': srcPath,
        '@video': path.resolve(process.cwd(), 'src'),
      },
      modules: [
        localNodeModules,
        ...(currentConfig.resolve?.modules ?? ['node_modules']),
      ],
    },
  };
});
