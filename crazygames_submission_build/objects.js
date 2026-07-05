// objects.js
// Handles Interactive Objects like Lockers and Desks for School Escape 3D

const LockerState = {
  Locked: 0,
  Unlocked: 1,
  Open: 2
};

class InteractableObject {
  constructor(game, x, z, rotation) {
    this.game = game;
    this.x = x;
    this.z = z;
    this.rotation = rotation;
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.group.rotation.y = rotation;
    
    this.id = Math.random().toString(36).substr(2, 9);
    this.isInteractable = true;
  }

  update() {}
  interact() {}
}

class Locker extends InteractableObject {
  constructor(game, x, z, rotation) {
    super(game, x, z, rotation);
    this.currentState = LockerState.Locked;
    this.storedItemIDs = [];
    
    // Build 3D Mesh
    let gltfModel;
    if (typeof AssetManager !== 'undefined') gltfModel = AssetManager.getModel('locker');
    
    if (gltfModel) {
      this.mesh = gltfModel;
      this.mesh.scale.set(0.6, 0.6, 0.6); // Adjust scale for KayKit model
      this.mesh.position.y = 0;
      this.mesh.traverse(child => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      this.group.add(this.mesh);
    } else {
      const mat = new THREE.MeshStandardMaterial({ color: 0x334455, roughness: 0.7, metalness: 0.3 });
      this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.8, 1.2), mat);
      this.mesh.position.y = 1.4;
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.group.add(this.mesh);
    }

    // Indicator Light
    this.lightMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    this.indicator = new THREE.Mesh(new THREE.SphereGeometry(0.08), this.lightMat);
    this.indicator.position.set(0, 2.5, 0.61);
    this.group.add(this.indicator);
    
    this.pointLight = new THREE.PointLight(0xff0000, 0.8, 2.5);
    this.pointLight.position.copy(this.indicator.position);
    this.group.add(this.pointLight);

    this.group.traverse(child => {
      if (child.isMesh) child.userData.cameraBlocker = true;
    });

    game.scene.add(this.group);
    
    // Random loot
    if (Math.random() > 0.4) {
      this.storedItemIDs.push(Math.random() > 0.5 ? 'Buch' : 'Schlüssel');
    }
    
    this._updateUI();
  }

  interact() {
    switch (this.currentState) {
      case LockerState.Locked:
        this._tryUnlock();
        break;
      case LockerState.Unlocked:
        this._openLocker();
        break;
      case LockerState.Open:
        this._searchOrHide();
        break;
    }
  }

  _tryUnlock() {
    if (!this.game.inventory) this.game.inventory = [];
    
    const keyIndex = this.game.inventory.indexOf('Schlüssel');
    if (keyIndex > -1) {
      this.currentState = LockerState.Unlocked;
      this.game._showToast('Schließfach entsperrt!', '#3ae2ce');
      this.game.inventory.splice(keyIndex, 1);
      this.game._updateInventoryUI();
      this._openLocker();
    } else {
      // Chance to be unlocked anyway
      if (Math.random() > 0.5) {
        this.currentState = LockerState.Unlocked;
        this._openLocker();
      } else {
        this.game._showToast('Verschlossen! Du brauchst einen Schlüssel.', '#ff5e7e');
        this.game.audio.pop();
      }
    }
  }

  _openLocker() {
    this.currentState = LockerState.Open;
    this.mesh.material.color.setHex(0x445566);
    this.game.audio.pickup(); // Sound "locker_open"
    this._updateUI();
  }

  _searchOrHide() {
    if (this.storedItemIDs.length > 0) {
      this.storedItemIDs.forEach(itemID => {
        if (!this.game.inventory) this.game.inventory = [];
        this.game.inventory.push(itemID);
        this.game._showToast(`Gefunden: ${itemID}!`, '#ffcf40');
      });
      this.storedItemIDs = [];
      this.game._updateInventoryUI();
    } else {
      // Wenn leer, kann man sich darin verstecken
      if (this.game.isHidden) {
        this.game._toggleHide(); // Aussteigen
      } else {
        this.game._toggleHideInObject(this);
      }
    }
  }

  _updateUI() {
    const isLocked = (this.currentState === LockerState.Locked);
    const color = isLocked ? 0xff0000 : 0x00ff00;
    this.lightMat.color.setHex(color);
    this.pointLight.color.setHex(color);
  }
}

class Desk extends InteractableObject {
  constructor(game, x, z, rotation) {
    super(game, x, z, rotation);
    this.hasBeenSearched = false;
    
    let deskModel;
    let chairModel;
    if (typeof AssetManager !== 'undefined') {
      deskModel = AssetManager.getModel('desk');
      chairModel = AssetManager.getModel('chair');
    }

    if (deskModel && chairModel) {
      this.deskMesh = deskModel;
      this.deskMesh.scale.set(0.6, 0.6, 0.6);
      this.deskMesh.position.y = 0;
      
      this.chairMesh = chairModel;
      this.chairMesh.scale.set(0.6, 0.6, 0.6);
      this.chairMesh.position.set(0, 0, 0.8);
      this.chairMesh.rotation.y = Math.PI; // Face the desk
      
      this.group.add(this.deskMesh);
      this.group.add(this.chairMesh);
      
      this.group.traverse(child => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
    } else {
      // Fallback
      // Tisch Platte
      const topMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 1), topMat);
      top.position.y = 1.0;
      top.castShadow = true;
      top.receiveShadow = true;
      this.group.add(top);

      // Beine
      const legMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
      for (let lx of [-0.7, 0.7]) {
        for (let lz of [-0.4, 0.4]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), legMat);
          leg.position.set(lx, 0.5, lz);
          leg.castShadow = true;
          this.group.add(leg);
        }
      }

      // Stuhl (Chair)
      const chairMat = new THREE.MeshStandardMaterial({ color: 0x113355, roughness: 0.8 });
      // Sitzfläche
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.6), chairMat);
      seat.position.set(0, 0.5, 0.8);
      seat.castShadow = true;
      this.group.add(seat);
      // Lehne
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.1), chairMat);
      back.position.set(0, 0.8, 1.05);
      back.castShadow = true;
      this.group.add(back);
      // Stuhlbeine
      for (let lx of [-0.25, 0.25]) {
        for (let lz of [0.55, 1.05]) {
          const cleg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), legMat);
          cleg.position.set(lx, 0.25, lz);
          cleg.castShadow = true;
          this.group.add(cleg);
        }
      }
    }

    this.group.traverse(child => {
      if (child.isMesh) child.userData.cameraBlocker = true;
    });

    game.scene.add(this.group);
  }

  interact() {
    if (this.hasBeenSearched) {
      this.game._showToast('Tisch ist leer.', '#8899aa');
      return;
    }
    this.hasBeenSearched = true;
    this.game.audio.pop();
    
    if (Math.random() > 0.6) {
      if (!this.game.inventory) this.game.inventory = [];
      const item = Math.random() > 0.5 ? 'Buch' : 'Notiz';
      this.game.inventory.push(item);
      this.game._showToast(`Gefunden: ${item}!`, '#ffcf40');
      this.game._updateInventoryUI();
    } else {
      this.game._showToast('Nichts Besonderes gefunden.', '#8899aa');
    }
  }
}
