import { useCurrentServer } from '/@/renderer/store';
import { hasFeatureWithVersion } from '/@/shared/api/utils';
import { ServerFeature } from '/@/shared/types/features-types';

export const useHandoffSupported = () =>
    hasFeatureWithVersion(useCurrentServer(), ServerFeature.SERVER_PLAY_QUEUE, 1);
