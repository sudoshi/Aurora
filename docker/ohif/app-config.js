/** OHIF Viewer configuration for Aurora.
 *  Served as a static file — OHIF reads window.config on boot.
 *  Orthanc DICOMweb is proxied read-only by nginx at /orthanc/, one
 *  authorized study at a time, so archive browsing and upload are off.
 */
window.config = {
  routerBasename: '/ohif/',

  whiteLabeling: {
    createLogoComponentFn: function () { return null; },
  },

  customizationService: {},

  extensions: [],
  modes: [],
  showStudyList: false,
  showLoadingIndicator: true,

  maxNumberOfWebWorkers: navigator.hardwareConcurrency || 6,

  showWarningMessageForCrossOrigin: false,
  showCPUFallbackMessage: false,
  strictZSpacingForVolumeViewport: true,

  studyPrefetcher: {
    enabled: false,
  },

  investigationalUseDialog: {
    option: 'never',
  },

  studyListFunctionsEnabled: false,

  cornerstoneExtensionConfig: {
    tools: {
      useNorm16Texture: true,
      preferSizeOverAccuracy: true,
    },
  },

  defaultDataSourceName: 'orthanc',
  dataSources: [
    {
      namespace: '@ohif/extension-default.dataSourcesModule.dicomweb',
      sourceName: 'orthanc',
      configuration: {
        friendlyName: 'Aurora PACS',
        name: 'orthanc',
        wadoUriRoot: '/orthanc/wado',
        qidoRoot: '/orthanc/dicom-web',
        wadoRoot: '/orthanc/dicom-web',
        qidoSupportsIncludeField: false,
        supportsReject: false,
        imageRendering: 'wadors',
        thumbnailRendering: 'wadors',
        enableStudyLazyLoad: true,
        supportsFuzzyMatching: false,
        supportsWildcard: true,
        dicomUploadEnabled: false,
        bulkDataURI: {
          enabled: true,
        },
        omitQuotationForMultipartRequest: true,
      },
    },
  ],
};
