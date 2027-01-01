'use strict';
// NM Anti-Cheat Kill v3.0 - Complete Gilla anti-cheat neutralization
// Targets: GillaIntegrity, GillaCodeCheck, GillaAntiCheat, GillaCloud,
//          GillaModeration, ShiftAuth, GillaSceneGuard, GillaNetWatch,
//          GillaIntegrityWatch, GillaBanHammer, GillaBotReport, GillaRoundCheck,
//          GillaReviewBoard, GillaMarks
// Method: Frida Il2Cpp class/method replacement at runtime

(function () {
  console.log('[nm-anti] NM Anti-Cheat Kill v3.0 starting...');

  // Hook dlopen to catch libil2cpp.so the instant it loads
  var patched = false;

  function tryPatch() {
    if (patched) return;
    var mod = Process.findModuleByName('libil2cpp.so');
    if (!mod) return;
    console.log('[nm-anti] libil2cpp.so at ' + mod.base);
    // Check if il2cpp is initialized (il2cpp_domain_get must exist)
    var domainGet = Module.findExportByName('libil2cpp.so', 'il2cpp_domain_get');
    if (!domainGet) {
      console.log('[nm-anti] il2cpp not initialized yet, retrying...');
      setTimeout(tryPatch, 100);
      return;
    }
    patched = true;
    try {
      patchAntiCheat();
    } catch (e) {
      console.log('[nm-anti] patch failed: ' + e + ', retrying...');
      patched = false;
      setTimeout(tryPatch, 500);
    }
  }

  // Method 1: Hook dlopen/android_dlopen_ext for instant detection
  try {
    var dlopenNames = ['android_dlopen_ext', 'dlopen'];
    dlopenNames.forEach(function (fname) {
      var addr = Module.findExportByName(null, fname);
      if (!addr) return;
      Interceptor.attach(addr, {
        onEnter: function (args) {
          var path = args[0];
          if (!path.isNull()) {
            this.path = path.readCString();
          }
        },
        onLeave: function (retval) {
          if (this.path && this.path.indexOf('libil2cpp.so') !== -1 && !patched) {
            console.log('[nm-anti] dlopen caught libil2cpp.so!');
            setTimeout(tryPatch, 50);
          }
        }
      });
    });
    console.log('[nm-anti] dlopen hooks installed');
  } catch (e) {
    console.log('[nm-anti] dlopen hook failed: ' + e);
  }

  // Method 2: Fallback polling in case dlopen hook misses it
  var pollTimer = setInterval(function () {
    if (patched) { clearInterval(pollTimer); return; }
    tryPatch();
  }, 200);
  setTimeout(function () { clearInterval(pollTimer); }, 60000);

  function patchAntiCheat() {
    // Resolve il2cpp exports
    var il2cpp_domain_get = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_domain_get'), 'pointer', []);
    var il2cpp_domain_get_assemblies = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_domain_get_assemblies'), 'pointer', ['pointer', 'pointer']);
    var il2cpp_assembly_get_image = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_assembly_get_image'), 'pointer', ['pointer']);
    var il2cpp_image_get_class_count = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_image_get_class_count'), 'uint32', ['pointer']);
    var il2cpp_image_get_class = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_image_get_class'), 'pointer', ['pointer', 'uint32']);
    var il2cpp_class_get_name = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_name'), 'pointer', ['pointer']);
    var il2cpp_class_get_namespace = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_namespace'), 'pointer', ['pointer']);
    var il2cpp_class_get_methods = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_methods'), 'pointer', ['pointer', 'pointer']);
    var il2cpp_method_get_name = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_method_get_name'), 'pointer', ['pointer']);
    var il2cpp_class_get_fields = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_fields'), 'pointer', ['pointer', 'pointer']);
    var il2cpp_field_get_name = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_field_get_name'), 'pointer', ['pointer']);
    var il2cpp_field_static_set_value = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_field_static_set_value'), 'void', ['pointer', 'pointer']);
    var il2cpp_field_static_get_value = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_field_static_get_value'), 'void', ['pointer', 'pointer']);
    var il2cpp_string_new = new NativeFunction(
      Module.findExportByName('libil2cpp.so', 'il2cpp_string_new'), 'pointer', ['pointer']);

    // Get domain and assemblies
    var domain = il2cpp_domain_get();
    var sizePtr = Memory.alloc(4);
    var assemblies = il2cpp_domain_get_assemblies(domain, sizePtr);
    var assemblyCount = sizePtr.readU32();
    console.log('[nm-anti] Found ' + assemblyCount + ' assemblies');

    // Find Assembly-CSharp image
    var csharpImage = null;
    for (var i = 0; i < assemblyCount; i++) {
      var assembly = assemblies.add(i * Process.pointerSize).readPointer();
      var image = il2cpp_assembly_get_image(assembly);
      var classCount = il2cpp_image_get_class_count(image);
      // Check first class namespace to identify Assembly-CSharp
      if (classCount > 50) {
        for (var j = 0; j < Math.min(classCount, 5); j++) {
          var klass = il2cpp_image_get_class(image, j);
          var ns = il2cpp_class_get_namespace(klass).readCString();
          if (ns === '' || ns === null) {
            csharpImage = image;
            break;
          }
        }
        if (csharpImage) break;
      }
    }

    if (!csharpImage) {
      console.log('[nm-anti] Could not find Assembly-CSharp');
      return;
    }

    var totalClasses = il2cpp_image_get_class_count(csharpImage);
    console.log('[nm-anti] Assembly-CSharp: ' + totalClasses + ' classes');

    // Build class map for target classes
    var targetClassNames = [
      'GillaIntegrity', 'GillaIntegrityWatch', 'GillaCodeCheck', 'GillaAntiCheat',
      'GillaCloud', 'GillaModeration', 'ShiftAuth', 'GillaSceneGuard',
      'GillaNetWatch', 'GillaBanHammer', 'GillaBotReport', 'GillaRoundCheck',
      'GillaReviewBoard', 'GillaMarks', 'MonsterNet'
    ];
    var classMap = {};

    for (var ci = 0; ci < totalClasses; ci++) {
      var klass = il2cpp_image_get_class(csharpImage, ci);
      var name = il2cpp_class_get_name(klass).readCString();
      if (targetClassNames.indexOf(name) !== -1) {
        classMap[name] = klass;
        console.log('[nm-anti] Found class: ' + name);
      }
    }

    // Helper: get method address from class
    function getMethodAddr(klass, methodName) {
      if (!klass) return null;
      var iter = Memory.alloc(Process.pointerSize);
      iter.writePointer(NULL);
      var method;
      while (!(method = il2cpp_class_get_methods(klass, iter)).isNull()) {
        var mname = il2cpp_method_get_name(method).readCString();
        if (mname === methodName) {
          // MethodInfo->methodPointer is at offset 0
          var funcPtr = method.readPointer();
          if (!funcPtr.isNull()) {
            return { method: method, addr: funcPtr, name: mname };
          }
        }
      }
      return null;
    }

    // Helper: NOP a method (replace with return-0/void)
    function nopMethod(className, methodName) {
      var klass = classMap[className];
      if (!klass) { console.log('[nm-anti] skip ' + className + '.' + methodName + ': class not found'); return; }
      var info = getMethodAddr(klass, methodName);
      if (!info) { console.log('[nm-anti] skip ' + className + '.' + methodName + ': method not found'); return; }
      try {
        Interceptor.replace(info.addr, new NativeCallback(function () { return NULL; }, 'pointer', ['pointer']));
        console.log('[nm-anti] killed ' + className + '.' + methodName);
      } catch (e) {
        console.log('[nm-anti] replace failed ' + className + '.' + methodName + ': ' + e);
      }
    }

    function nopVoid(className, methodName) {
      var klass = classMap[className];
      if (!klass) return;
      var info = getMethodAddr(klass, methodName);
      if (!info) return;
      try {
        Interceptor.replace(info.addr, new NativeCallback(function () {}, 'void', ['pointer']));
        console.log('[nm-anti] voided ' + className + '.' + methodName);
      } catch (e) {
        console.log('[nm-anti] void failed ' + className + '.' + methodName + ': ' + e);
      }
    }

    function returnFalse(className, methodName) {
      var klass = classMap[className];
      if (!klass) return;
      var info = getMethodAddr(klass, methodName);
      if (!info) return;
      try {
        Interceptor.replace(info.addr, new NativeCallback(function () { return 0; }, 'int', ['pointer']));
        console.log('[nm-anti] falsed ' + className + '.' + methodName);
      } catch (e) {
        console.log('[nm-anti] false failed ' + className + '.' + methodName + ': ' + e);
      }
    }

    function returnEmpty(className, methodName) {
      var klass = classMap[className];
      if (!klass) return;
      var info = getMethodAddr(klass, methodName);
      if (!info) return;
      try {
        var emptyStr = il2cpp_string_new(Memory.allocUtf8String(""));
        Interceptor.replace(info.addr, new NativeCallback(function () { return emptyStr; }, 'pointer', ['pointer']));
        console.log('[nm-anti] emptied ' + className + '.' + methodName);
      } catch (e) {}
    }

    // ================================================================
    // LAYER 1: GillaIntegrity - the main root/Frida/injection detector
    // Returns arrays of detection results; we make them all return empty
    // ================================================================
    var integrityStringGetters = [
      'get_FridaFiles', 'get_FridaThreads', 'get_InjectDirs', 'get_Injected',
      'get_LibcHookSpots', 'get_GlibThreads', 'get_NativeLibs',
      'get_RootApps', 'get_RootActivities', 'get_RootPaths',
      'get_CheatApps', 'get_CheatActivities', 'get_MetaApps',
      'get_MetaLibs', 'get_StoreInstallers',
      // Obfuscated aliases (526036)
      'get_DustLens', 'get_NextNoise', 'get_HintBounds', 'get_GripPair',
      'get_LayerRay', 'get_FadeRows', 'get_FlareFog', 'get_ChunkMargin',
      'get_TrailHalo', 'get_TileThumb', 'get_InnerElbow', 'get_CoolMist',
      'get_ChunkFrame', 'get_EchoThumb', 'get_PageCycle', 'get_RingGap',
      'get_GlowCell', 'get_BeamWave', 'get_NearSheen', 'get_GapColumn',
      'get_SoftMist', 'get_GridMesh', 'get_InnerTimer', 'get_WaveOutline',
      'get_InnerFinger', 'get_PadSlots', 'get_PanelSway', 'get_SwayRope',
      'get_UpperBlur', 'get_LinePanel', 'get_PhasePad', 'get_EchoGap',
      'get_LoopHandle', 'get_TrailRay', 'get_NodeLoop', 'get_GapPad',
      'get_BlurSwing'
    ];
    integrityStringGetters.forEach(function (m) { nopMethod('GillaIntegrity', m); });

    var integrityIntGetters = [
      'get_FridaPorts', 'get_WatchPorts', 'get_DebuggerPorts',
      'get_WristRig', 'get_LineDial', 'get_DialSwing'
    ];
    integrityIntGetters.forEach(function (m) { nopMethod('GillaIntegrity', m); });

    // String finder methods
    ['RootPath', 'FridaThread', 'FridaServer', 'Tracer', 'AdbOverWifi',
     'DebuggerServer', 'GlibThread', 'BridgeFinding', 'BridgeRan', 'LiveFinding'
    ].forEach(function (m) { nopMethod('GillaIntegrity', m); });

    // Detection methods with args
    ['MagiskMountIn', 'LibcHooked', 'CodeHooks', 'Frida', 'InjectedIn'
    ].forEach(function (m) { nopMethod('GillaIntegrity', m); });

    // Obfuscated integrity methods
    ['WidenGrain', 'TurnNoise', 'StackPivotLoop', 'WrapRope', 'EaseGrid',
     'NudgeDial', 'GatherStripe', 'WakeRim', 'ToggleOutline', 'TickPanel',
     'BounceMistTrail', 'HoldLine', 'SmoothGlow', 'WidenColumnOrder',
     'SpreadPaceGauge', 'AnchorGlowFlare', 'SweepRimStage',
     'TintIndexStrip', 'FitSheenEcho', 'SkipPanel', 'BuildShade',
     'ApplyLine', 'RefreshRangeShadow'
    ].forEach(function (m) { nopMethod('GillaIntegrity', m); });

    // ================================================================
    // LAYER 2: GillaCodeCheck - code integrity validator
    // ================================================================
    ['get_ChunkBar', 'get_SlotSlots',
     'TurnLine', 'ScaleZone', 'MovePanel', 'FitRippleElbow',
     'StoreSize', 'AimBatch', 'ApplyCorner', 'ClampBatchBeat',
     'TiltLabel', 'DimReach', 'CenterPalm', 'GroupTimer',
     'OrderRope', 'HoldDriftDepth', 'WeighGrip', 'JoinNoise',
     'ScaleLabelLens', 'NudgeRay', 'RaiseTrail', 'PairBorder',
     'WeighSway', 'PoolLoopSize', 'FlushHintPad', 'TurnEcho',
     'PruneArm', 'WidenStripe'
    ].forEach(function (m) { nopMethod('GillaCodeCheck', m); });

    // ================================================================
    // LAYER 3: GillaAntiCheat - the main AC toggle class
    // ================================================================
    returnFalse('GillaAntiCheat', 'get_Enabled');
    returnFalse('GillaAntiCheat', 'IsTampered');
    nopVoid('GillaAntiCheat', 'Disable');
    nopVoid('GillaAntiCheat', 'SkipChecks');
    nopVoid('GillaAntiCheat', 'ClearFlags');

    // Set static fields on GillaAntiCheat
    var acKlass = classMap['GillaAntiCheat'];
    if (acKlass) {
      var fIter = Memory.alloc(Process.pointerSize);
      fIter.writePointer(NULL);
      var field;
      while (!(field = il2cpp_class_get_fields(acKlass, fIter)).isNull()) {
        var fname = il2cpp_field_get_name(field).readCString();
        if (fname === 'ReportsEnabled' || fname === 'KickOnDetect') {
          var falseVal = Memory.alloc(4);
          falseVal.writeU32(0);
          il2cpp_field_static_set_value(field, falseVal);
          console.log('[nm-anti] GillaAntiCheat.' + fname + ' = false');
        } else if (fname === 'Strikes') {
          var zeroVal = Memory.alloc(4);
          zeroVal.writeU32(0);
          il2cpp_field_static_set_value(field, zeroVal);
          console.log('[nm-anti] GillaAntiCheat.Strikes = 0');
        }
      }
    }

    // ================================================================
    // LAYER 4: ShiftAuth - authentication/device checks
    // ================================================================
    ['FadeFinger', 'GatherTotalRope', 'FadeShade', 'StretchBlur',
     'FillRope', 'RoundSpan', 'RefreshBeat', 'FoldBlur',
     'RoundStrip', 'WidenStyle', 'SnapGlossSwing', 'SampleCycleColumn',
     'MergeFinger', 'CenterKnob'
    ].forEach(function (m) { nopMethod('ShiftAuth', m); });

    // ================================================================
    // LAYER 5: GillaCloud - ban state management
    // Clear all ban fields
    // ================================================================
    ['OrderEdge', 'StepDust', 'TintArc', 'WarmThumbStyle'
    ].forEach(function (m) { nopVoid('GillaCloud', m); });

    // ================================================================
    // LAYER 6: Other guard classes
    // ================================================================
    // GillaSceneGuard
    ['PairBatch', 'CenterSpotPath', 'SeekPhaseEcho', 'StretchDialGroup', 'TakeRange', 'TrimFrame'
    ].forEach(function (m) { nopMethod('GillaSceneGuard', m); });

    // GillaNetWatch
    ['CacheLoop', 'CountTiles', 'PruneRatio', 'RoundCell'
    ].forEach(function (m) { nopMethod('GillaNetWatch', m); });

    // GillaIntegrityWatch
    ['StampBounds', 'ResizePlaneIndex'
    ].forEach(function (m) { nopVoid('GillaIntegrityWatch', m); });

    // GillaBanHammer
    ['WrapStyle', 'AnchorGlow'
    ].forEach(function (m) { nopVoid('GillaBanHammer', m); });

    // GillaBotReport
    ['GrowSparkShadow', 'LevelCurveChain', 'PoseGroup', 'FlipMargin', 'QueueGaugeBand', 'TintCell'
    ].forEach(function (m) { nopVoid('GillaBotReport', m); });

    // GillaRoundCheck
    ['CenterRimFrame', 'BlendOrderStripe', 'MergeKnob', 'SnapOrder'
    ].forEach(function (m) { nopMethod('GillaRoundCheck', m); });

    // GillaReviewBoard
    ['StoreGrid', 'SnapCornerTimer'
    ].forEach(function (m) { nopVoid('GillaReviewBoard', m); });

    // GillaMarks
    ['AlignBadge', 'RoundNoise'
    ].forEach(function (m) { nopVoid('GillaMarks', m); });

    // GillaCodeAnswer
    nopMethod('GillaCodeAnswer', 'PickPage');
    nopMethod('GillaCodeAnswer', 'LevelBones');

    console.log('[nm-anti] All anti-cheat layers neutralized');

    // ================================================================
    // LAYER 7: Ban state clear (runtime field wipe)
    // Periodically clear ban fields to prevent re-banning
    // ================================================================
    function clearBanState() {
      try {
        var cloud = classMap['GillaCloud'];
        var mod = classMap['GillaModeration'];
        if (cloud) {
          var fI = Memory.alloc(Process.pointerSize);
          fI.writePointer(NULL);
          var f;
          while (!(f = il2cpp_class_get_fields(cloud, fI)).isNull()) {
            var fn = il2cpp_field_get_name(f).readCString();
            if (fn.indexOf('Banned') !== -1 || fn.indexOf('HoldForGood') !== -1 ||
                fn.indexOf('Problem') !== -1) {
              var z = Memory.alloc(Process.pointerSize);
              z.writeU64(0);
              try { il2cpp_field_static_set_value(f, z); } catch (e) {}
            }
          }
        }
        if (mod) {
          var fI2 = Memory.alloc(Process.pointerSize);
          fI2.writePointer(NULL);
          var f2;
          while (!(f2 = il2cpp_class_get_fields(mod, fI2)).isNull()) {
            var fn2 = il2cpp_field_get_name(f2).readCString();
            if (fn2.indexOf('keptOut') !== -1 || fn2.indexOf('banTold') !== -1 ||
                fn2.indexOf('kickTold') !== -1 || fn2.indexOf('wasKicked') !== -1 ||
                fn2.indexOf('KickUntil') !== -1 || fn2.indexOf('MuteUntil') !== -1 ||
                fn2.indexOf('KickWhy') !== -1 || fn2.indexOf('MuteWhy') !== -1) {
              var z2 = Memory.alloc(Process.pointerSize);
              z2.writeU64(0);
              try { il2cpp_field_static_set_value(f2, z2); } catch (e) {}
            }
          }
        }
        // Re-zero GillaAntiCheat fields
        if (acKlass) {
          var fI3 = Memory.alloc(Process.pointerSize);
          fI3.writePointer(NULL);
          var f3;
          while (!(f3 = il2cpp_class_get_fields(acKlass, fI3)).isNull()) {
            var fn3 = il2cpp_field_get_name(f3).readCString();
            if (fn3 === 'Strikes' || fn3 === 'ReportsEnabled' || fn3 === 'KickOnDetect') {
              var z3 = Memory.alloc(4);
              z3.writeU32(0);
              try { il2cpp_field_static_set_value(f3, z3); } catch (e) {}
            }
          }
        }
      } catch (e) {
        console.log('[nm-anti] ban clear error: ' + e);
      }
    }

    // Clear ban state now and every 10 seconds
    clearBanState();
    setInterval(clearBanState, 10000);

    console.log('[nm-anti] Ban state clearer running every 10s');
    console.log('[nm-anti] === NM Anti-Cheat Kill v3.0 COMPLETE ===');
  }
})();
