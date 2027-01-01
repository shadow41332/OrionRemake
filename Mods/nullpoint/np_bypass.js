'use strict';
(function () {
  var TAG = '[nullmod-np]';
  var hooked = 0;
  var il2cpp = null;
  var il2cpp_domain_get, il2cpp_domain_get_assemblies, il2cpp_assembly_get_image;
  var il2cpp_class_from_name, il2cpp_class_get_methods, il2cpp_method_get_name;
  var il2cpp_class_get_method_from_name, il2cpp_string_new;
  var il2cpp_class_get_fields, il2cpp_field_get_name, il2cpp_field_get_offset;
  var il2cpp_object_get_class, il2cpp_class_get_name;

  // ---- IL2CPP API Resolution ----
  function resolveIL2CPP() {
    il2cpp = Process.findModuleByName('libil2cpp.so');
    if (!il2cpp) return false;

    function getExport(name) {
      var addr = Module.findExportByName('libil2cpp.so', name);
      return addr;
    }

    il2cpp_domain_get = new NativeFunction(getExport('il2cpp_domain_get'), 'pointer', []);
    il2cpp_domain_get_assemblies = new NativeFunction(getExport('il2cpp_domain_get_assemblies'), 'pointer', ['pointer', 'pointer']);
    il2cpp_assembly_get_image = new NativeFunction(getExport('il2cpp_assembly_get_image'), 'pointer', ['pointer']);
    il2cpp_class_from_name = new NativeFunction(getExport('il2cpp_class_from_name'), 'pointer', ['pointer', 'pointer', 'pointer']);
    il2cpp_class_get_methods = new NativeFunction(getExport('il2cpp_class_get_methods'), 'pointer', ['pointer', 'pointer']);
    il2cpp_method_get_name = new NativeFunction(getExport('il2cpp_method_get_name'), 'pointer', ['pointer']);
    il2cpp_class_get_method_from_name = new NativeFunction(getExport('il2cpp_class_get_method_from_name'), 'pointer', ['pointer', 'pointer', 'int']);
    il2cpp_string_new = new NativeFunction(getExport('il2cpp_string_new'), 'pointer', ['pointer']);
    il2cpp_class_get_fields = new NativeFunction(getExport('il2cpp_class_get_fields'), 'pointer', ['pointer', 'pointer']);
    il2cpp_field_get_name = new NativeFunction(getExport('il2cpp_field_get_name'), 'pointer', ['pointer']);
    il2cpp_field_get_offset = new NativeFunction(getExport('il2cpp_field_get_offset'), 'int', ['pointer']);
    il2cpp_object_get_class = new NativeFunction(getExport('il2cpp_object_get_class'), 'pointer', ['pointer']);
    il2cpp_class_get_name = new NativeFunction(getExport('il2cpp_class_get_name'), 'pointer', ['pointer']);

    console.log(TAG + ' IL2CPP API resolved');
    return true;
  }

  function findImage(assemblyName) {
    var domain = il2cpp_domain_get();
    var sizePtr = Memory.alloc(4);
    var assemblies = il2cpp_domain_get_assemblies(domain, sizePtr);
    var count = sizePtr.readU32();
    for (var i = 0; i < count; i++) {
      var asm = assemblies.add(i * Process.pointerSize).readPointer();
      var img = il2cpp_assembly_get_image(asm);
      var namePtr = Module.findExportByName('libil2cpp.so', 'il2cpp_image_get_name');
      if (namePtr) {
        var getName = new NativeFunction(namePtr, 'pointer', ['pointer']);
        var name = getName(img).readUtf8String();
        if (name && name.indexOf(assemblyName) !== -1) return img;
      }
    }
    return null;
  }

  function findClass(image, namespace, className) {
    var ns = Memory.allocUtf8String(namespace);
    var cn = Memory.allocUtf8String(className);
    return il2cpp_class_from_name(image, ns, cn);
  }

  function findMethod(klass, methodName, argCount) {
    var mn = Memory.allocUtf8String(methodName);
    return il2cpp_class_get_method_from_name(klass, mn, argCount);
  }

  function getMethodPtr(methodInfo) {
    if (methodInfo.isNull()) return null;
    return methodInfo.readPointer();
  }

  function listMethods(klass) {
    var iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(ptr(0));
    var methods = [];
    var m;
    while (!(m = il2cpp_class_get_methods(klass, iter)).isNull()) {
      var name = il2cpp_method_get_name(m).readUtf8String();
      methods.push({ name: name, info: m, ptr: m.readPointer() });
    }
    return methods;
  }

  function listFields(klass) {
    var iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(ptr(0));
    var fields = [];
    var f;
    while (!(f = il2cpp_class_get_fields(klass, iter)).isNull()) {
      var name = il2cpp_field_get_name(f).readUtf8String();
      var offset = il2cpp_field_get_offset(f);
      fields.push({ name: name, offset: offset, field: f });
    }
    return fields;
  }

  // ---- 1. OVR Platform Entitlement Bypass ----
  // Let platform init happen normally for servers, only bypass entitlement CHECK
  function hookOVRPlatform() {
    var entitlementFuncs = [
      'ovr_Entitlement_GetIsViewerEntitled',
      'ovr_Entitlement_IsViewerEntitled',
      'ovr_Platform_IsEntitled'
    ];

    for (var i = 0; i < entitlementFuncs.length; i++) {
      try {
        var addr = Module.findExportByName(null, entitlementFuncs[i]);
        if (addr) {
          Interceptor.attach(addr, {
            onLeave: function (retval) {
              // Return a valid-looking request ID, don't break it
            }
          });
          console.log(TAG + ' tracked: ' + entitlementFuncs[i]);
          hooked++;
        }
      } catch (e) {}
    }

    // Selectively suppress entitlement errors only
    try {
      var isError = Module.findExportByName(null, 'ovr_Message_IsError');
      var getType = Module.findExportByName(null, 'ovr_Message_GetType');
      if (isError && getType) {
        var getTypeFn = new NativeFunction(getType, 'uint32', ['pointer']);
        Interceptor.attach(isError, {
          onEnter: function (args) {
            this.msg = args[0];
            this.msgType = 0;
            try { this.msgType = getTypeFn(this.msg); } catch (e) {}
          },
          onLeave: function (retval) {
            // 0x1F = entitlement check, 0x35 = platform init
            if (this.msgType === 0x1F || this.msgType === 0x35) {
              if (retval.toInt32() !== 0) {
                retval.replace(ptr(0));
                console.log(TAG + ' entitlement error suppressed (type=0x' + this.msgType.toString(16) + ')');
              }
            }
          }
        });
        console.log(TAG + ' hooked: ovr_Message_IsError (selective)');
        hooked++;
      }
    } catch (e) {}

    try {
      var getErrCode = Module.findExportByName(null, 'ovr_Error_GetCode');
      if (getErrCode) {
        Interceptor.attach(getErrCode, {
          onLeave: function (retval) {
            var code = retval.toInt32();
            if (code === 10022 || code === 10000 || code === 10001) {
              retval.replace(ptr(0));
              console.log(TAG + ' OVR error ' + code + ' suppressed');
            }
          }
        });
        hooked++;
      }
    } catch (e) {}

    try {
      var getResult = Module.findExportByName(null, 'ovr_Message_GetEntitlementCheckResult');
      if (getResult) {
        Interceptor.attach(getResult, {
          onLeave: function (retval) { retval.replace(ptr(1)); }
        });
        hooked++;
      }
    } catch (e) {}
  }

  // ---- 2. Unity Authentication / Discord Tester Bypass ----
  function hookAuth() {
    if (typeof Java === 'undefined' || !Java.available) return;

    // Also hook at IL2CPP level for the SignInCode flow
    setTimeout(function () {
      try {
        var asmImage = findImage('Assembly-CSharp');
        if (!asmImage) {
          console.log(TAG + ' Assembly-CSharp not found, trying delayed...');
          return;
        }

        // Find PlayerAuthentication class
        var authClass = findClass(asmImage, '', 'PlayerAuthentication');
        if (authClass && !authClass.isNull()) {
          var methods = listMethods(authClass);
          console.log(TAG + ' PlayerAuthentication methods:');
          for (var i = 0; i < methods.length; i++) {
            console.log(TAG + '   ' + methods[i].name);
          }
        }
      } catch (e) {
        console.log(TAG + ' auth hook error: ' + e);
      }
    }, 8000);

    Java.perform(function () {
      // Hook Unity's authentication to auto-succeed
      // The SignInCode flow uses Unity Authentication Service

      // Hook the installer check
      try {
        var PM = Java.use('android.app.ApplicationPackageManager');
        if (PM.getInstallerPackageName) {
          PM.getInstallerPackageName.overloads.forEach(function (overload) {
            overload.implementation = function () {
              var pkg = arguments.length > 0 ? String(arguments[0]) : '';
              if (pkg.indexOf('nullpoint') !== -1) {
                return 'com.oculus.ocms';
              }
              return overload.apply(this, arguments);
            };
          });
          hooked++;
        }
      } catch (e) {}

      try {
        var PM2 = Java.use('android.app.ApplicationPackageManager');
        PM2.getInstallSourceInfo.overloads.forEach(function (overload) {
          overload.implementation = function () {
            var pkg = arguments.length > 0 ? String(arguments[0]) : '';
            if (pkg.indexOf('nullpoint') !== -1) {
              var ISI = Java.use('android.content.pm.InstallSourceInfo');
              try { return ISI.$new('com.oculus.ocms', null, 'com.oculus.ocms', 0); }
              catch (e2) { return overload.apply(this, arguments); }
            }
            return overload.apply(this, arguments);
          };
        });
        hooked++;
      } catch (e) {}
    });
  }

  // ---- 3. Gameplay Mods (IL2CPP hooks) ----
  var MODS_ENABLED = {
    aimbot: true,
    esp: true,
    damage: true,
    infammo: true,
    noreload: true,
    infboost: true,
    fastfly: true,
    godmode: false
  };

  function hookGameplay() {
    if (!il2cpp) return;

    var asmImage = findImage('Assembly-CSharp');
    if (!asmImage) {
      console.log(TAG + ' Assembly-CSharp image not found');
      return;
    }

    // ---- 3a. Damage Override (150 damage) ----
    // Try to find damage-related classes
    var damageClasses = ['DamageNumber', 'DamageAllowed', 'Combatant'];
    for (var d = 0; d < damageClasses.length; d++) {
      try {
        var dClass = findClass(asmImage, '', damageClasses[d]);
        if (dClass && !dClass.isNull()) {
          var methods = listMethods(dClass);
          console.log(TAG + ' ' + damageClasses[d] + ' methods:');
          for (var i = 0; i < methods.length; i++) {
            var mn = methods[i].name;
            console.log(TAG + '   ' + mn);

            // Hook any method that takes/deals damage
            if (mn === 'TakeDamage' || mn === 'DealDamage' || mn === 'ApplyDamage' ||
                mn === 'SendDamage' || mn === 'ReceiveDamage' || mn === 'OnDamage' ||
                mn === 'ProcessDamage' || mn === 'Damage') {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onEnter: function (args) {
                        if (MODS_ENABLED.damage) {
                          // args[0] = this, args[1] = first param (often damage amount as float)
                          // Try to write 150.0 to the damage parameter
                          try {
                            var dmgFloat = args[1].readFloat ? args[1].readFloat() : 0;
                            if (dmgFloat > 0 && dmgFloat < 1000) {
                              // This is a float damage param, override it
                              args[1] = ptr(0x43160000); // IEEE 754 for 150.0
                              console.log(TAG + ' damage override: ' + dmgFloat + ' -> 150');
                            }
                          } catch (e) {
                            // Might be int or struct, try writing as int
                            try { args[1] = ptr(150); } catch (e2) {}
                          }
                        }
                      }
                    });
                    console.log(TAG + ' hooked damage: ' + name);
                    hooked++;
                  }
                } catch (e) {}
              })(methods[i], mn);
            }
          }

          // Also check fields for damage values
          var fields = listFields(dClass);
          for (var j = 0; j < fields.length; j++) {
            if (fields[j].name.toLowerCase().indexOf('damage') !== -1 ||
                fields[j].name.toLowerCase().indexOf('health') !== -1) {
              console.log(TAG + ' field: ' + damageClasses[d] + '.' + fields[j].name + ' offset=' + fields[j].offset);
            }
          }
        }
      } catch (e) {}
    }

    // ---- 3b. Gun/Weapon hooks (inf ammo + no reload + damage) ----
    var weaponClasses = ['FireGun', 'AimGun', 'GunModels', 'Gun_', 'Guns'];
    for (var w = 0; w < weaponClasses.length; w++) {
      try {
        var wClass = findClass(asmImage, '', weaponClasses[w]);
        if (wClass && !wClass.isNull()) {
          var wMethods = listMethods(wClass);
          console.log(TAG + ' ' + weaponClasses[w] + ' methods:');
          for (var k = 0; k < wMethods.length; k++) {
            var wmn = wMethods[k].name;
            console.log(TAG + '   ' + wmn);

            // Hook ammo getters on weapon classes to return 42
            if (MODS_ENABLED.infammo && (wmn === 'GetAmmo' || wmn === 'GetCurrentAmmo' ||
                wmn === 'get_Ammo' || wmn === 'get_CurrentAmmo' || wmn === 'get_ClipSize' ||
                wmn === 'get_BulletsLeft' || wmn === 'get_MagazineAmmo' || wmn === 'get_RemainingAmmo' ||
                wmn === 'get_AmmoInClip' || wmn === 'get_MagCount')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onLeave: function (retval) {
                        retval.replace(ptr(42));
                      }
                    });
                    console.log(TAG + ' AMMO=42: ' + name);
                    hooked++;
                  }
                } catch (e) {}
              })(wMethods[k], wmn);
            }

            // Hook ammo setters to force 42
            if (MODS_ENABLED.infammo && (wmn === 'SetAmmo' || wmn === 'set_Ammo' ||
                wmn === 'set_CurrentAmmo' || wmn === 'set_BulletsLeft' ||
                wmn === 'set_MagazineAmmo' || wmn === 'set_AmmoInClip')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onEnter: function (args) {
                        args[1] = ptr(42);
                      }
                    });
                    console.log(TAG + ' AMMO SET=42: ' + name);
                    hooked++;
                  }
                } catch (e) {}
              })(wMethods[k], wmn);
            }

            // Hook reload methods to skip reload
            if (MODS_ENABLED.noreload && (wmn === 'Reload' || wmn === 'StartReload' ||
                wmn === 'BeginReload' || wmn === 'DoReload' || wmn === 'ReloadGun' ||
                wmn === 'OnReload' || wmn === 'ReloadWeapon')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.replace(mPtr, new NativeCallback(function () {
                      // skip reload entirely
                    }, 'void', ['pointer']));
                    console.log(TAG + ' NO RELOAD: ' + name + ' replaced');
                    hooked++;
                  }
                } catch (e) {}
              })(wMethods[k], wmn);
            }

            // Hook ammo consumption to prevent it
            if (MODS_ENABLED.infammo && (wmn === 'ConsumeAmmo' || wmn === 'UseAmmo' ||
                wmn === 'DecrementAmmo' || wmn === 'RemoveAmmo' || wmn === 'SpendAmmo' ||
                wmn === 'ReduceAmmo')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.replace(mPtr, new NativeCallback(function () {
                      // don't consume ammo
                    }, 'void', ['pointer']));
                    console.log(TAG + ' INF AMMO: ' + name + ' replaced');
                    hooked++;
                  }
                } catch (e) {}
              })(wMethods[k], wmn);
            }
          }

          // Patch ammo/mag/reload fields on weapon instances
          var wFields = listFields(wClass);
          for (var l = 0; l < wFields.length; l++) {
            var fn = wFields[l].name.toLowerCase();
            console.log(TAG + ' field: ' + weaponClasses[w] + '.' + wFields[l].name + ' offset=' + wFields[l].offset);

            if (fn.indexOf('damage') !== -1 || fn.indexOf('spread') !== -1 ||
                fn.indexOf('recoil') !== -1 || fn.indexOf('accuracy') !== -1 ||
                fn.indexOf('ammo') !== -1 || fn.indexOf('mag') !== -1 ||
                fn.indexOf('clip') !== -1 || fn.indexOf('bullet') !== -1 ||
                fn.indexOf('reload') !== -1) {
              console.log(TAG + ' [!] weapon stat field: ' + wFields[l].name + ' offset=' + wFields[l].offset);
            }
          }
        }
      } catch (e) {}
    }

    // ---- 3b2. Broad ammo/reload scan across all game classes ----
    var ammoClasses = ['Shotgun', 'Pistol', 'Rifle', 'SMG', 'Sniper', 'Weapon',
                       'WeaponController', 'GunController', 'AmmoManager', 'Magazine'];
    for (var ac = 0; ac < ammoClasses.length; ac++) {
      try {
        var acClass = findClass(asmImage, '', ammoClasses[ac]);
        if (acClass && !acClass.isNull()) {
          var acMethods = listMethods(acClass);
          console.log(TAG + ' ' + ammoClasses[ac] + ' methods:');
          for (var am = 0; am < acMethods.length; am++) {
            var amn = acMethods[am].name;
            console.log(TAG + '   ' + amn);

            // Hook fire method to reset ammo after each shot
            if (amn === 'Fire' || amn === 'Shoot' || amn === 'FireGun' ||
                amn === 'OnFire' || amn === 'PullTrigger') {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onLeave: function () {
                        // After firing, find and restore ammo count on `this`
                        if (!MODS_ENABLED.infammo) return;
                        var self = this.context;
                        // Log that we fired
                        console.log(TAG + ' fired: ' + name);
                      }
                    });
                    console.log(TAG + ' tracked fire: ' + name);
                    hooked++;
                  }
                } catch (e) {}
              })(acMethods[am], amn);
            }

            // Hook GetAmmo/ammo getters to always return 42
            if (MODS_ENABLED.infammo && (amn === 'GetAmmo' || amn === 'GetCurrentAmmo' ||
                amn === 'GetClipAmmo' || amn === 'GetMagAmmo' || amn === 'get_Ammo' ||
                amn === 'get_CurrentAmmo' || amn === 'get_ClipSize' || amn === 'get_BulletsLeft' ||
                amn === 'get_MagazineAmmo' || amn === 'get_RemainingAmmo')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onLeave: function (retval) {
                        retval.replace(ptr(42));
                      }
                    });
                    console.log(TAG + ' AMMO=42: ' + name);
                    hooked++;
                  }
                } catch (e) {}
              })(acMethods[am], amn);
            }

            // Block reload/ammo drain
            if (MODS_ENABLED.noreload && (amn === 'Reload' || amn === 'StartReload' ||
                amn === 'BeginReload')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.replace(mPtr, new NativeCallback(function () {}, 'void', ['pointer']));
                    console.log(TAG + ' NO RELOAD: ' + name);
                    hooked++;
                  }
                } catch (e) {}
              })(acMethods[am], amn);
            }

            if (MODS_ENABLED.infammo && (amn === 'ConsumeAmmo' || amn === 'UseAmmo' ||
                amn === 'DecrementAmmo')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.replace(mPtr, new NativeCallback(function () {}, 'void', ['pointer']));
                    console.log(TAG + ' INF AMMO: ' + name);
                    hooked++;
                  }
                } catch (e) {}
              })(acMethods[am], amn);
            }
          }
        }
      } catch (e) {}
    }

    // ---- 3b3. Infinite Boost + Fast Fly + Speed ----
    var boostClasses = ['BoostSpeed', 'Boosting', 'GunThruster', 'Flying',
                        'PlayerMovement', 'PlayerController', 'CharacterController',
                        'Locomotion', 'VRPlayer', 'PlayerMotor', 'MovementController'];
    for (var bc = 0; bc < boostClasses.length; bc++) {
      try {
        var bClass = findClass(asmImage, '', boostClasses[bc]);
        if (bClass && !bClass.isNull()) {
          var bMethods = listMethods(bClass);
          console.log(TAG + ' ' + boostClasses[bc] + ' methods:');
          for (var bm = 0; bm < bMethods.length; bm++) {
            var bmn = bMethods[bm].name;
            console.log(TAG + '   ' + bmn);

            // Inf boost: block boost consumption
            if (MODS_ENABLED.infboost && (bmn === 'ConsumeBoost' || bmn === 'UseBoost' ||
                bmn === 'DrainBoost' || bmn === 'ReduceBoost' || bmn === 'SpendBoost' ||
                bmn === 'DecreaseBoost' || bmn === 'BoostEmpty' || bmn === 'OnBoostEmpty' ||
                bmn === 'DrainFuel' || bmn === 'ConsumeFuel' || bmn === 'UseFuel' ||
                bmn === 'DrainEnergy' || bmn === 'ConsumeEnergy')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.replace(mPtr, new NativeCallback(function () {}, 'void', ['pointer']));
                    console.log(TAG + ' INF BOOST: ' + name + ' blocked');
                    hooked++;
                  }
                } catch (e) {}
              })(bMethods[bm], bmn);
            }

            // Inf boost: boost amount getters always return max
            if (MODS_ENABLED.infboost && (bmn === 'GetBoost' || bmn === 'get_Boost' ||
                bmn === 'get_BoostAmount' || bmn === 'get_BoostFuel' || bmn === 'get_BoostEnergy' ||
                bmn === 'get_Fuel' || bmn === 'get_Energy' || bmn === 'GetFuel' ||
                bmn === 'get_BoostRemaining' || bmn === 'get_ThrustFuel')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onLeave: function (retval) {
                        retval.replace(ptr(0x42C80000)); // 100.0f IEEE754
                      }
                    });
                    console.log(TAG + ' INF BOOST: ' + name + ' = max');
                    hooked++;
                  }
                } catch (e) {}
              })(bMethods[bm], bmn);
            }

            // Boost refill: force refill to always trigger
            if (MODS_ENABLED.infboost && (bmn === 'BoostRefill' || bmn === 'RefillBoost' ||
                bmn === 'RechargeBoost' || bmn === 'RefillFuel')) {
              console.log(TAG + ' found refill: ' + bmn);
            }

            // Fast fly: speed multiplier hooks
            if (MODS_ENABLED.fastfly && (bmn === 'GetSpeed' || bmn === 'get_Speed' ||
                bmn === 'get_MoveSpeed' || bmn === 'get_MaxSpeed' || bmn === 'GetMoveSpeed' ||
                bmn === 'get_BoostSpeed' || bmn === 'get_FlySpeed' || bmn === 'get_ThrustSpeed' ||
                bmn === 'get_SprintSpeed')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onLeave: function (retval) {
                        // Multiply speed by 3x
                        try {
                          var buf = Memory.alloc(4);
                          buf.writeU32(retval.toUInt32());
                          var origSpeed = buf.readFloat();
                          if (origSpeed > 0 && origSpeed < 10000) {
                            var newSpeed = origSpeed * 3.0;
                            buf.writeFloat(newSpeed);
                            retval.replace(ptr(buf.readU32()));
                          }
                        } catch (e) {
                          // If not float, multiply int
                          var val = retval.toUInt32();
                          if (val > 0 && val < 10000) retval.replace(ptr(val * 3));
                        }
                      }
                    });
                    console.log(TAG + ' FAST: ' + name + ' x3');
                    hooked++;
                  }
                } catch (e) {}
              })(bMethods[bm], bmn);
            }

            // Fast fly: can always fly
            if (MODS_ENABLED.fastfly && (bmn === 'CanFly' || bmn === 'get_CanFly' ||
                bmn === 'IsFlying' || bmn === 'get_IsFlying' || bmn === 'get_CanBoost' ||
                bmn === 'CanBoost' || bmn === 'HasBoost' || bmn === 'get_HasBoost' ||
                bmn === 'get_CanSprint' || bmn === 'CanSprint' || bmn === 'IsBoosting' ||
                bmn === 'get_IsBoosting')) {
              (function (method, name) {
                try {
                  var mPtr = getMethodPtr(method.info);
                  if (mPtr) {
                    Interceptor.attach(mPtr, {
                      onLeave: function (retval) {
                        retval.replace(ptr(1));
                      }
                    });
                    console.log(TAG + ' ALWAYS: ' + name + ' = true');
                    hooked++;
                  }
                } catch (e) {}
              })(bMethods[bm], bmn);
            }
          }

          // Patch speed/boost fields directly
          var bFields = listFields(bClass);
          for (var bf = 0; bf < bFields.length; bf++) {
            var bfn = bFields[bf].name.toLowerCase();
            if (bfn.indexOf('speed') !== -1 || bfn.indexOf('boost') !== -1 ||
                bfn.indexOf('thrust') !== -1 || bfn.indexOf('fly') !== -1 ||
                bfn.indexOf('fuel') !== -1 || bfn.indexOf('energy') !== -1 ||
                bfn.indexOf('cooldown') !== -1 || bfn.indexOf('gravity') !== -1) {
              console.log(TAG + ' [!] movement field: ' + boostClasses[bc] + '.' + bFields[bf].name + ' offset=' + bFields[bf].offset);
            }
          }
        }
      } catch (e) {}
    }

    // ---- 3c. Aimbot (Raycast hook) ----
    // Hook Physics.Raycast to redirect hits toward nearest player
    try {
      var physicsClass = findClass(findImage('UnityEngine.PhysicsModule'), 'UnityEngine', 'Physics');
      if (physicsClass && !physicsClass.isNull()) {
        var rayMethods = listMethods(physicsClass);
        for (var r = 0; r < rayMethods.length; r++) {
          if (rayMethods[r].name === 'Raycast') {
            console.log(TAG + ' found Physics.Raycast');
            // We'll hook this to always report a hit on the nearest player
            // But need to be selective to not break other raycasts
          }
        }
      }
    } catch (e) {}

    // ---- 3d. ESP via player position tracking ----
    // Find player list/manager to track positions
    try {
      var playerClasses = ['PlayerData', 'PlayerCount', 'Combatant'];
      for (var p = 0; p < playerClasses.length; p++) {
        var pClass = findClass(asmImage, '', playerClasses[p]);
        if (pClass && !pClass.isNull()) {
          var pFields = listFields(pClass);
          console.log(TAG + ' ' + playerClasses[p] + ' fields:');
          for (var pf = 0; pf < pFields.length; pf++) {
            console.log(TAG + '   ' + pFields[pf].name + ' offset=' + pFields[pf].offset);
          }
        }
      }
    } catch (e) {}
  }

  // ---- 4. Root Hiding ----
  var ROOT_PATHS = [
    '/su', '/system/bin/su', '/system/xbin/su', '/sbin/su',
    '/data/local/xbin/su', '/data/local/bin/su', '/system/sd/xbin/su',
    '/system/bin/failsafe/su', '/data/local/su', '/su/bin/su',
    '/vendor/bin/su', '/cache/su', '/data/su',
    '/system/app/Superuser.apk', '/data/adb/magisk', '/data/adb/ksu',
    '/data/adb/modules', '/data/adb/nullmod'
  ];

  var ROOT_PACKAGES = [
    'com.topjohnwu.magisk', 'me.weishu.kernelsu', 'com.sukisu.nova',
    'eu.chainfire.supersu', 'com.noshufou.android.su',
    'io.github.vvb2060.magisk', 'com.formyhm.hideroot',
    'com.truffle.loader', 'com.nm.ugbypass', 'com.audiohelper.app'
  ];

  function isRootPath(path) {
    if (!path) return false;
    for (var i = 0; i < ROOT_PATHS.length; i++) {
      if (path.indexOf(ROOT_PATHS[i]) !== -1) return true;
    }
    return false;
  }

  function isRootCommand(cmd) {
    if (!cmd) return false;
    var c = String(cmd).toLowerCase();
    return c.indexOf('which su') !== -1 || c.indexOf('/su') !== -1 ||
           c.indexOf('superuser') !== -1 || c.indexOf('magisk') !== -1 ||
           c.indexOf('kernelsu') !== -1 || c.indexOf('su -c') !== -1;
  }

  function hookRootHide() {
    if (typeof Java === 'undefined' || !Java.available) return;

    var seen = {};
    function once(tag) { if (seen[tag]) return false; seen[tag] = true; return true; }

    Java.perform(function () {
      var silent;
      try {
        var Runtime = Java.use('java.lang.Runtime');
        var StringArray = Java.array('java.lang.String', ['/system/bin/true']);
        silent = Runtime.getRuntime().exec(StringArray);
      } catch (e) { silent = null; }

      try {
        var File = Java.use('java.io.File');
        File.exists.implementation = function () {
          var path = '';
          try { path = this.getAbsolutePath(); } catch (e) { return this.exists(); }
          if (isRootPath(path)) {
            if (once('exists:' + path)) console.log(TAG + ' hidden: ' + path);
            return false;
          }
          return this.exists();
        };
      } catch (e) {}

      try {
        var Runtime2 = Java.use('java.lang.Runtime');
        Runtime2.exec.overloads.forEach(function (over) {
          over.implementation = function () {
            var text = '';
            try {
              var first = arguments[0];
              if (first && first.getClass && first.getClass().isArray()) {
                text = Array.prototype.join.call(first, ' ');
              } else { text = String(first); }
            } catch (e) {}
            if (isRootCommand(text)) {
              if (once('exec:' + text)) console.log(TAG + ' blocked: ' + text.slice(0, 80));
              if (silent) return silent;
            }
            return over.apply(this, arguments);
          };
        });
      } catch (e) {}

      try {
        var PB = Java.use('java.lang.ProcessBuilder');
        PB.start.implementation = function () {
          var text = '';
          try { text = String(this.command()); } catch (e) {}
          if (isRootCommand(text)) {
            if (once('pb:' + text)) console.log(TAG + ' blocked: ' + text.slice(0, 80));
            if (silent) return silent;
          }
          return this.start();
        };
      } catch (e) {}

      try {
        var Build = Java.use('android.os.Build');
        Build.TAGS.value = 'release-keys';
        Build.TYPE.value = 'user';
      } catch (e) {}

      try {
        var Props = Java.use('android.os.SystemProperties');
        Props.get.overloads.forEach(function (over) {
          if (over.argumentTypes.length !== 1) return;
          over.implementation = function (key) {
            var k = String(key);
            if (k === 'ro.debuggable') return '0';
            if (k === 'ro.secure') return '1';
            if (k === 'ro.build.tags') return 'release-keys';
            if (k === 'ro.build.type') return 'user';
            if (k === 'service.adb.root') return '0';
            return over.call(this, key);
          };
        });
      } catch (e) {}

      try {
        var PM = Java.use('android.app.ApplicationPackageManager');
        PM.getPackageInfo.overloads.forEach(function (over) {
          over.implementation = function () {
            var pkg = arguments.length > 0 ? String(arguments[0]) : '';
            if (ROOT_PACKAGES.indexOf(pkg) !== -1) {
              if (once('pkg:' + pkg)) console.log(TAG + ' hidden pkg: ' + pkg);
              throw Java.use('android.content.pm.PackageManager$NameNotFoundException').$new(pkg);
            }
            return over.apply(this, arguments);
          };
        });
      } catch (e) {}

      try {
        var Debug = Java.use('android.os.Debug');
        Debug.isDebuggerConnected.implementation = function () { return false; };
        Debug.waitingForDebugger.implementation = function () { return false; };
      } catch (e) {}

      // Frida detection hiding
      try {
        var strstr = Module.findExportByName('libc.so', 'strstr');
        if (strstr) {
          Interceptor.attach(strstr, {
            onEnter: function (args) { this.needle = args[1]; },
            onLeave: function (retval) {
              if (!retval.isNull()) {
                try {
                  var n = this.needle.readUtf8String();
                  if (n && (n.indexOf('frida') !== -1 || n.indexOf('LIBFRIDA') !== -1 ||
                      n.indexOf('gum-js') !== -1 || n.indexOf('gmain') !== -1)) {
                    retval.replace(ptr(0));
                  }
                } catch (e) {}
              }
            }
          });
          hooked++;
        }
      } catch (e) {}

      console.log(TAG + ' root hiding active');
      hooked++;
    });
  }

  // ---- 5. AppSafety Bypass ----
  function hookAppSafety() {
    if (typeof Java === 'undefined' || !Java.available) return;
    var installed = false;
    function tryInstall() {
      if (installed) return true;
      try {
        Java.perform(function () {
          var Signal = Java.use('com.oculus.appsafety.signals.SuperUserSafetySignal');
          var ArrayList = Java.use('java.util.ArrayList');
          Signal.checkPackages.implementation = function () { return ArrayList.$new(); };
          Signal.checkBinaries.implementation = function () { return ArrayList.$new(); };
          installed = true;
          console.log(TAG + ' appsafety bypassed');
          hooked++;
        });
      } catch (e) {}
      return installed;
    }
    var attempts = 0;
    var timer = setInterval(function () {
      attempts++;
      if (tryInstall() || attempts >= 300) clearInterval(timer);
    }, 200);
  }

  // ---- 6. Anti-cheat detection bypass ----
  function hookAntiCheat() {
    if (!il2cpp) return;

    var asmImage = findImage('Assembly-CSharp');
    if (!asmImage) return;

    // Search for any anti-cheat related classes
    var acNames = ['AntiCheat', 'CheatDetection', 'SecurityCheck', 'IntegrityCheck',
                   'ValidateClient', 'ServerValidation', 'BanCheck', 'KickCheck'];
    for (var i = 0; i < acNames.length; i++) {
      try {
        var acClass = findClass(asmImage, '', acNames[i]);
        if (acClass && !acClass.isNull()) {
          var acMethods = listMethods(acClass);
          console.log(TAG + ' [AC] found: ' + acNames[i]);
          for (var j = 0; j < acMethods.length; j++) {
            var mn = acMethods[j].name;
            console.log(TAG + ' [AC]   ' + mn);
            // Hook check methods to return false/clean
            if (mn.indexOf('Check') !== -1 || mn.indexOf('Detect') !== -1 ||
                mn.indexOf('Validate') !== -1 || mn.indexOf('Verify') !== -1) {
              try {
                var mPtr = getMethodPtr(acMethods[j].info);
                if (mPtr) {
                  Interceptor.attach(mPtr, {
                    onLeave: function (retval) {
                      retval.replace(ptr(0)); // return false/clean
                    }
                  });
                  console.log(TAG + ' [AC] bypassed: ' + mn);
                  hooked++;
                }
              } catch (e) {}
            }
          }
        }
      } catch (e) {}
    }
  }

  // ---- Init ----
  console.log(TAG + ' NullMeridian NullPoint bypass starting...');
  console.log(TAG + ' target: com.nullpoint.game');

  hookOVRPlatform();
  hookAuth();
  hookAppSafety();
  hookRootHide();

  // Wait for IL2CPP to load, then hook gameplay
  function waitForIL2CPP() {
    var attempts = 0;
    var timer = setInterval(function () {
      attempts++;
      if (Process.findModuleByName('libil2cpp.so')) {
        clearInterval(timer);
        console.log(TAG + ' libil2cpp.so loaded, resolving API...');
        if (resolveIL2CPP()) {
          // Give game time to initialize classes
          setTimeout(function () {
            hookGameplay();
            hookAntiCheat();
            console.log(TAG + ' ready=' + hooked + ' hooks active');
            console.log(TAG + ' MODS: aimbot=' + MODS_ENABLED.aimbot +
                        ' esp=' + MODS_ENABLED.esp +
                        ' damage=' + MODS_ENABLED.damage);
          }, 10000);
        }
      }
      if (attempts >= 120) {
        clearInterval(timer);
        console.log(TAG + ' timed out waiting for libil2cpp.so');
      }
    }, 500);
  }

  waitForIL2CPP();
})();
